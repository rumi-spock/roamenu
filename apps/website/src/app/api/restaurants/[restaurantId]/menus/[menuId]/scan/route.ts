import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { hasAllowedImageSignature } from "@/lib/request-security";
import { loadRestaurant, restaurantErrorResponse } from "@/lib/restaurant-request";
import { newAiCallMetrics } from "@/services/ai-usage";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { menuPromptVersion } from "@/services/menu-scanner";
import { hasPdfSignature } from "@/services/pdf-menu";
import { scanMenuPage, scanPdfIntoMenu } from "@/services/restaurant-scan";

export const runtime = "nodejs";
export const maxDuration = 300;
// Leaves time to answer, and give the upload back, before the platform stops the function.
const deadlineMargin = 15_000;
const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type ScanRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/**
 * Multipart: `menu` (one page image, or a PDF of up to 10 pages), optional `uploadId` (to add a page to the upload in progress)
 * and `mode` (`replace`, the default, or `append` to add to the menu). The first page uses an upload.
 * A PDF is a whole upload by itself: all its pages are scanned at once, and `uploadId` is ignored.
 */
export async function POST(request: Request, { params }: ScanRouteProps): Promise<Response> {
  const startedAt = Date.now();
  const requestId = getRequestId(request);
  // Calls, models and tokens of this request's AI scans, for the completion log.
  const metrics = newAiCallMetrics();
  const { restaurantId, menuId } = await params;
  const { maxUploadBytes, scanningEnabled } = getMenuScanConfig();
  if (!scanningEnabled) return apiError(request, 503, "scanning_disabled", "Menu scanning is temporarily unavailable. Try again later.");
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;

  if (Number(request.headers.get("content-length") ?? 0) > maxUploadBytes + 64 * 1024) {
    return apiError(request, 413, "image_too_large", "Menu image is too large.", { limitMegabytes: Math.round(maxUploadBytes / (1024 * 1024)) });
  }
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(request, 400, "invalid_image", "Upload a menu image to scan.");
  }
  const file = formData.get("menu");
  const mode = formData.get("mode") === "append" ? "append" : "replace";
  if (file instanceof File && (file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
    if (file.size > maxUploadBytes) return apiError(request, 413, "pdf_too_large", "The PDF is too large.", { limit: Math.round(maxUploadBytes / (1024 * 1024)) });
    const pdf = new Uint8Array(await file.arrayBuffer());
    if (!hasPdfSignature(pdf)) return apiError(request, 400, "invalid_pdf", "The uploaded file is not a PDF.");
    try {
      const outcome = await scanPdfIntoMenu({
        userId: loaded.userId,
        access: loaded.access,
        restaurant: loaded.restaurant,
        menuId,
        pdf,
        mode,
        requestId,
        metrics,
        deadline: startedAt + maxDuration * 1000 - deadlineMargin,
      });
      if (!outcome) return apiError(request, 404, "not_found", "Menu not found.");
      logEvent("restaurant_menu_pdf_scan_completed", { requestId, elapsedMs: Date.now() - startedAt, items: outcome.addedItems, failedPages: outcome.failedPages.length, promptVersion: menuPromptVersion, ...metrics });
      return corsJson(request, outcome);
    } catch (error: unknown) {
      return restaurantErrorResponse(request, error, "restaurant_menu_pdf_scan_failed");
    }
  }
  if (!(file instanceof File) || !allowedMimeTypes.has(file.type)) return apiError(request, 400, "invalid_image", "Menu image must be a JPEG, PNG, or WebP.");
  if (file.size > maxUploadBytes) return apiError(request, 413, "image_too_large", "Menu image is too large.", { limitMegabytes: Math.round(maxUploadBytes / (1024 * 1024)) });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasAllowedImageSignature(bytes, file.type)) return apiError(request, 400, "invalid_image", "The uploaded image could not be verified.");
  const uploadId = formData.get("uploadId");

  try {
    const outcome = await scanMenuPage({
      userId: loaded.userId,
      access: loaded.access,
      restaurant: loaded.restaurant,
      menuId,
      image: { mimeType: file.type, dataBase64: Buffer.from(bytes).toString("base64") },
      uploadId: typeof uploadId === "string" && uploadId ? uploadId : null,
      mode,
      deadline: startedAt + maxDuration * 1000 - deadlineMargin,
      requestId,
      metrics,
    });
    if (!outcome) return apiError(request, 404, "not_found", "Menu not found.");
    logEvent("restaurant_menu_scan_completed", { requestId, elapsedMs: Date.now() - startedAt, items: outcome.addedItems, pagesLeft: outcome.pagesLeft, promptVersion: menuPromptVersion, ...metrics });
    return corsJson(request, outcome);
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_scan_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
