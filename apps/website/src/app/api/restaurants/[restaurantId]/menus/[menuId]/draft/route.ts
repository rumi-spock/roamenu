import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getMenuDraft, saveMenuDraft } from "@/services/restaurant-store";

type DraftRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

export async function GET(request: Request, { params }: DraftRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: false });
  if (loaded instanceof Response) return loaded;
  try {
    const result = await getMenuDraft(loaded.restaurant.id, menuId);
    return result ? corsJson(request, result) : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_draft_read_failed");
  }
}

/**
 * Body: the whole draft, `{ sections, items }`, and `baseVersion`: the `draftVersion` the edit started
 * from. When the draft has changed since (another device saved), the save is refused with 409
 * draft_changed rather than overwriting those changes. Without `baseVersion` (older app builds) the save
 * always wins. Saving uses no edits: only translating does.
 */
export async function PUT(request: Request, { params }: DraftRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const body = parsed.body as { baseVersion?: unknown } | null;
    const baseVersion = Number.isSafeInteger(body?.baseVersion) ? (body?.baseVersion as number) : null;
    const result = await saveMenuDraft(loaded.restaurant.id, menuId, parsed.body, baseVersion);
    return result ? corsJson(request, result) : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_draft_save_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
