import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { loadRestaurant, restaurantErrorResponse } from "@/lib/restaurant-request";
import { newAiCallMetrics } from "@/services/ai-usage";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { menuPromptVersion } from "@/services/menu-scanner";
import { hasPdfSignature } from "@/services/pdf-menu";
import { importPdfMenus } from "@/services/restaurant-scan";

export const runtime = "nodejs";
export const maxDuration = 300;
// Leaves time to answer, and give the upload back, before the platform stops the function.
const deadlineMargin = 15_000;

type ImportRouteProps = { params: Promise<{ restaurantId: string }> };

/**
 * Multipart: `menu` (a PDF of up to 10 pages) and optional `name` (the menu's name when the PDF holds
 * one menu, usually the file name). Creates one menu per menu the PDF holds (food, drinks…), as drafts
 * to check. Uses one upload. Answers `{ menus, addedItems, failedPages, usage }`.
 */
export async function POST(request: Request, { params }: ImportRouteProps): Promise<Response> {
  const startedAt = Date.now();
  const { restaurantId } = await params;
  const { maxUploadBytes, scanningEnabled } = getMenuScanConfig();
  if (!scanningEnabled) return apiError(request, 503, "scanning_disabled", "Menu scanning is temporarily unavailable. Try again later.");
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;

  const tooLarge = () => apiError(request, 413, "pdf_too_large", "The PDF is too large.", { limit: Math.round(maxUploadBytes / (1024 * 1024)) });
  if (Number(request.headers.get("content-length") ?? 0) > maxUploadBytes + 64 * 1024) return tooLarge();
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(request, 400, "invalid_pdf", "Upload a PDF menu.");
  }
  const file = formData.get("menu");
  if (!(file instanceof File)) return apiError(request, 400, "invalid_pdf", "Upload a PDF menu.");
  if (file.size > maxUploadBytes) return tooLarge();
  const pdf = new Uint8Array(await file.arrayBuffer());
  if (!hasPdfSignature(pdf)) return apiError(request, 400, "invalid_pdf", "The uploaded file is not a PDF.");
  const name = formData.get("name");

  try {
    const metrics = newAiCallMetrics();
    const outcome = await importPdfMenus({
      userId: loaded.userId,
      access: loaded.access,
      restaurant: loaded.restaurant,
      pdf,
      fallbackName: typeof name === "string" ? name : "",
      deadline: startedAt + maxDuration * 1000 - deadlineMargin,
      requestId: getRequestId(request),
      metrics,
    });
    // metrics: every AI call of the import (page scans and grouping), with their tokens.
    logEvent("restaurant_pdf_import_completed", { requestId: getRequestId(request), elapsedMs: Date.now() - startedAt, menus: outcome.menus.length, items: outcome.addedItems, failedPages: outcome.failedPages.length, promptVersion: menuPromptVersion, ...metrics });
    return corsJson(request, outcome);
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_pdf_import_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
