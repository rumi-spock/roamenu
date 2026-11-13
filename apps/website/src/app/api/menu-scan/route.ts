import { NextResponse } from "next/server";
import { isMenuScanLanguage, type MenuScanLanguage } from "@/lib/language";
import { corsJson, corsOptions } from "@/lib/cors";
import { hasAllowedImageSignature } from "@/lib/request-security";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { reserveAiScan } from "@/services/rate-limit";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { createGeminiMenuScanner, geminiMenuTimeoutMilliseconds, MenuScannerConfigurationError, MenuScannerOutputLimitError, MenuScannerProviderError } from "@/services/menu-scanner";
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
  if (!scanningEnabled) return corsJson(request, { code: "scanning_disabled", error: "Menu scanning is temporarily unavailable. Try again later." }, { status: 503 });
  if (request.headers.get("x-client") !== "mobile") return corsJson(request, { error: "Menu scanning is available in the mobile app." }, { status: 403 });
  const user = await authenticateMobileRequest(request);
  if (!user) return corsJson(request, { code: "authentication_required", error: "Sign in or create an account to continue scanning." }, { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return corsJson(request, { error: "Upload a menu image to scan." }, { status: 400 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxUploadBytes + 64 * 1024) return corsJson(request, { error: `Menu image is too large. Use an image under ${uploadLimitMegabytes} MB.` }, { status: 413 });
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return corsJson(request, { error: "Upload a menu image to scan." }, { status: 400 });
  }
  const file = formData.get("menu");
  if (!(file instanceof File)) return corsJson(request, { error: "Upload a menu image to scan." }, { status: 400 });
  if (!allowedMimeTypes.has(file.type) || file.size > maxUploadBytes) return corsJson(request, { error: `Menu image must be a JPEG, PNG, or WebP under ${uploadLimitMegabytes} MB.` }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasAllowedImageSignature(bytes, file.type)) return corsJson(request, { error: "The uploaded image could not be verified." }, { status: 400 });
  const requestedLanguage = formData.get("language");
  const language: MenuScanLanguage = typeof requestedLanguage === "string" && isMenuScanLanguage(requestedLanguage) ? requestedLanguage : "en";

  const reservation = await reserveAiScan(user.sub);
  if (reservation.access === "rate-limited") {
    if (reservation.limit === "global") {
      logEvent("menu_scan_daily_global_limit_reached", { requestId });
      return corsJson(request, { code: "daily_capacity_reached", error: "Menu scanning has reached its daily capacity. Try again later." }, { status: 503 });
    }
    const error = reservation.limit === "user"
      ? `You have reached your daily scan limit of ${dailyUserRequests}. Try again tomorrow.`
      : "Too many scan attempts today. Try again tomorrow.";
    return corsJson(request, { code: "rate_limited", error }, { status: 429 });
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
    if (error instanceof AiScanConfigurationError || error instanceof MenuScannerConfigurationError) return corsJson(request, { error: "AI menu scanning is not configured." }, { status: 503 });
    if (error instanceof MenuScannerOutputLimitError) return corsJson(request, { code: "menu_too_large", error: "This menu has too many items to scan all at once. Try scanning one section at a time." }, { status: 422 });
    if (error instanceof MenuScannerProviderError) {
      const providerName = selectedProvider?.provider === "openai" ? "OpenAI" : "Gemini";
      return corsJson(request, { error: `AI menu scan failed while contacting ${providerName}.` }, { status: 502 });
    }
    return corsJson(request, { error: "AI menu scan failed. Please try again." }, { status: 502 });
  }
}

export function OPTIONS(request: Request): NextResponse { return corsOptions(request); }