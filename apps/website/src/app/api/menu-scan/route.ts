import { NextResponse } from "next/server";
import { isMenuScanLanguage, type MenuScanLanguage } from "@/lib/language";
import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { hasAllowedImageSignature } from "@/lib/request-security";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { reserveAiScan } from "@/services/rate-limit";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { createGeminiMenuScanner, MenuScannerConfigurationError, MenuScannerOutputLimitError, menuPromptVersion } from "@/services/menu-scanner";
import { createOpenAiMenuScanner } from "@/services/openai-menu-scanner";
import { AiScanConfigurationError, orderAiScanProviders, type AiScanProviderConfig } from "@/services/ai-scan-provider";
import { AllProvidersFailedError, isScanTimeout, providerTimeoutMilliseconds, scanWithFallback } from "@/services/menu-scan-fallback";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { createHeadingTranslator, headingRepairPromptVersion, repairSectionHeadings } from "@/services/menu-heading-repair";

export const runtime = "nodejs";
// Every provider attempt, including a fallback, must finish within this; see scanDeadlineMargin.
export const maxDuration = 300;
// Leaves time to answer (and refund the quota) before the platform stops the function.
const scanDeadlineMargin = 15_000;
// The heading repair is a small text request; it is skipped when less time than this is left.
const headingRepairMinimumMilliseconds = 5_000;
const headingRepairMaximumMilliseconds = 20_000;

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  const requestId = getRequestId(request);
  const { maxUploadBytes, dailyUserRequests, scanningEnabled, providerFallbackEnabled } = getMenuScanConfig();
  const uploadLimitMegabytes = Math.round(maxUploadBytes / (1024 * 1024));
  if (!scanningEnabled) return apiError(request, 503, "scanning_disabled", "Menu scanning is temporarily unavailable. Try again later.");
  if (request.headers.get("x-client") !== "mobile") return apiError(request, 403, "mobile_app_required", "Menu scanning is available in the mobile app.");
  const user = await authenticateMobileRequest(request);
  if (!user) return apiError(request, 401, "authentication_required", "Sign in or create an account to continue scanning.");
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return apiError(request, 400, "invalid_image", "Upload a menu image to scan.");
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxUploadBytes + 64 * 1024) return apiError(request, 413, "image_too_large", `Menu image is too large. Use an image under ${uploadLimitMegabytes} MB.`, { limitMegabytes: uploadLimitMegabytes });
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(request, 400, "invalid_image", "Upload a menu image to scan.");
  }
  const file = formData.get("menu");
  if (!(file instanceof File)) return apiError(request, 400, "invalid_image", "Upload a menu image to scan.");
  if (file.size > maxUploadBytes) return apiError(request, 413, "image_too_large", `Menu image is too large. Use an image under ${uploadLimitMegabytes} MB.`, { limitMegabytes: uploadLimitMegabytes });
  if (!allowedMimeTypes.has(file.type)) return apiError(request, 400, "invalid_image", "Menu image must be a JPEG, PNG, or WebP.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasAllowedImageSignature(bytes, file.type)) return apiError(request, 400, "invalid_image", "The uploaded image could not be verified.");
  const requestedLanguage = formData.get("language");
  const language: MenuScanLanguage = typeof requestedLanguage === "string" && isMenuScanLanguage(requestedLanguage) ? requestedLanguage : "en";

  const reservation = await reserveAiScan(user.sub);
  if (reservation.access === "rate-limited") {
    if (reservation.limit === "global") {
      logEvent("menu_scan_daily_global_limit_reached", { requestId });
      return apiError(request, 503, "daily_capacity_reached", "Menu scanning has reached its daily capacity. Try again later.");
    }
    // The quota error keeps its original wording; `limit` lets the app show the number in any language.
    if (reservation.limit === "user") {
      return apiError(request, 429, "scan_limit_reached", `You have reached your daily scan limit of ${dailyUserRequests}. Try again tomorrow.`, { limit: dailyUserRequests });
    }
    return apiError(request, 429, "rate_limited", "Too many scan attempts today. Try again tomorrow.");
  }
  try {
    // Without the fallback, each scan uses one provider (alternating when both are configured).
    const ordered = orderAiScanProviders();
    const providers = providerFallbackEnabled ? ordered : ordered.slice(0, 1);
    logEvent("menu_scan_provider_started", {
      requestId,
      provider: providers[0].provider,
      model: providers[0].model,
      promptVersion: menuPromptVersion,
      bytes: bytes.byteLength,
    });
    const outcome = await scanWithFallback(
      providers,
      { mimeType: file.type, dataBase64: Buffer.from(bytes).toString("base64"), language },
      {
        deadline: startedAt + maxDuration * 1000 - scanDeadlineMargin,
        createScanner,
        onAttemptFailed: ({ provider, error, elapsedMs }) => logError("menu_scan_provider_failed", error, {
          requestId,
          provider: provider.provider,
          model: provider.model,
          promptVersion: menuPromptVersion,
          elapsedMs,
          timeoutMs: providerTimeoutMilliseconds(provider),
        }),
      },
    );
    logEvent("menu_scan_completed", {
      requestId,
      elapsedMs: Date.now() - startedAt,
      itemCount: outcome.result.items.length,
      provider: outcome.provider.provider,
      model: outcome.provider.model,
      promptVersion: menuPromptVersion,
      fallback: outcome.failures.length > 0,
      usage: outcome.usage,
    });
    // Section headings the AI left untranslated (seen on long menus) are translated in one small extra request.
    let result = outcome.result;
    const repairTimeLeft = startedAt + maxDuration * 1000 - scanDeadlineMargin - Date.now();
    if (repairTimeLeft >= headingRepairMinimumMilliseconds) {
      const timeoutMs = Math.min(repairTimeLeft, headingRepairMaximumMilliseconds);
      try {
        const repair = await repairSectionHeadings(result, language, createHeadingTranslator(outcome.provider, timeoutMs));
        result = repair.result;
        if (repair.repaired > 0) logEvent("menu_scan_headings_repaired", { requestId, provider: outcome.provider.provider, repaired: repair.repaired, promptVersion: headingRepairPromptVersion });
      } catch (error) {
        // The scan itself worked: answer with the headings as scanned.
        logError("menu_scan_heading_repair_failed", error, { requestId, provider: outcome.provider.provider, promptVersion: headingRepairPromptVersion });
      }
    }
    return corsJson(request, result);
  } catch (error) {
    const failures = error instanceof AllProvidersFailedError ? error.failures : [];
    logError("menu_scan_failed", error instanceof AllProvidersFailedError ? error.lastError : error, {
      requestId,
      elapsedMs: Date.now() - startedAt,
      providers: failures.map((failure) => failure.provider.provider),
      promptVersion: menuPromptVersion,
    });
    await reservation.release().catch((releaseError: unknown) => logError("menu_scan_quota_release_failed", releaseError, { requestId }));
    const cause = error instanceof AllProvidersFailedError ? error.lastError : error;
    if (cause instanceof AiScanConfigurationError || cause instanceof MenuScannerConfigurationError) return apiError(request, 503, "service_unavailable", "AI menu scanning is not configured.");
    if (cause instanceof MenuScannerOutputLimitError) return apiError(request, 422, "menu_too_large", "This menu has too many items to scan all at once. Try scanning one section at a time.");
    // Usually a menu with so many dishes that the AI could not list them all in time.
    if (isScanTimeout(cause)) return apiError(request, 504, "scan_timed_out", "This menu took too long to scan. Try scanning one section at a time.");
    return apiError(request, 502, "scan_failed", "AI menu scan failed. Please try again.");
  }
}

function createScanner(provider: AiScanProviderConfig) {
  return provider.provider === "gemini"
    ? createGeminiMenuScanner(provider.apiKey, provider.model)
    : createOpenAiMenuScanner(provider.apiKey, provider.model);
}

export function OPTIONS(request: Request): NextResponse { return corsOptions(request); }