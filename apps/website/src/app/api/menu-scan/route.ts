import { NextResponse } from "next/server";
import { isMenuScanLanguage, type MenuScanLanguage } from "@/lib/language";
import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { hasAllowedImageSignature } from "@/lib/request-security";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { reserveAiScan } from "@/services/rate-limit";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { createGeminiMenuScanner, geminiMenuTimeoutMilliseconds, MenuScannerConfigurationError, MenuScannerOutputLimitError } from "@/services/menu-scanner";
import { createOpenAiMenuScanner, openAiMenuTimeoutMilliseconds } from "@/services/openai-menu-scanner";
import { AiScanConfigurationError, selectAiScanProvider, type AiScanProviderConfig } from "@/services/ai-scan-provider";
import { getMenuScanConfig } from "@/services/menu-scan-config";

export const runtime = "nodejs";
// Must exceed the longest provider timeout (OpenAI allows up to 180 s).
export const maxDuration = 300;

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  const requestId = getRequestId(request);
  const { maxUploadBytes, dailyUserRequests, scanningEnabled } = getMenuScanConfig();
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
  let selectedProvider: AiScanProviderConfig | undefined;
  try {
    selectedProvider = selectAiScanProvider();
    const scanner = selectedProvider.provider === "gemini"
      ? createGeminiMenuScanner(selectedProvider.apiKey, selectedProvider.model)
      : createOpenAiMenuScanner(selectedProvider.apiKey, selectedProvider.model);
    logEvent("menu_scan_provider_started", {
      requestId,
      provider: selectedProvider.provider,
      model: selectedProvider.model,
      bytes: bytes.byteLength,
    });
    const result = await scanner.scan({ mimeType: file.type, dataBase64: Buffer.from(bytes).toString("base64"), language });
    logEvent("menu_scan_completed", {
      requestId,
      elapsedMs: Date.now() - startedAt,
      itemCount: result.items.length,
      provider: selectedProvider.provider,
      model: selectedProvider.model,
      usage: scanner.usage,
    });
    return corsJson(request, result);
  } catch (error) {
    logError("menu_scan_failed", error, {
      requestId,
      elapsedMs: Date.now() - startedAt,
      provider: selectedProvider?.provider,
      model: selectedProvider?.model,
      timeoutMs: selectedProvider?.provider === "openai"
        ? openAiMenuTimeoutMilliseconds()
        : selectedProvider?.provider === "gemini"
          ? geminiMenuTimeoutMilliseconds()
          : undefined,
    });
    await reservation.release().catch((releaseError: unknown) => logError("menu_scan_quota_release_failed", releaseError, { requestId }));
    if (error instanceof AiScanConfigurationError || error instanceof MenuScannerConfigurationError) return apiError(request, 503, "service_unavailable", "AI menu scanning is not configured.");
    if (error instanceof MenuScannerOutputLimitError) return apiError(request, 422, "menu_too_large", "This menu has too many items to scan all at once. Try scanning one section at a time.");
    return apiError(request, 502, "scan_failed", "AI menu scan failed. Please try again.");
  }
}

export function OPTIONS(request: Request): NextResponse { return corsOptions(request); }