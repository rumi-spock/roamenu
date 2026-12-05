import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId } from "@/lib/observability";
import { loadRestaurant, withPlanLanguages, restaurantErrorResponse } from "@/lib/restaurant-request";
import { syncTranslations } from "@/services/restaurant-translations";

export const runtime = "nodejs";
// A long menu in 31 languages takes a few dozen AI calls, several at a time.
export const maxDuration = 300;

type SyncRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** Translates everything out of date into the guest languages. See TranslationSyncResult. */
export async function POST(request: Request, { params }: SyncRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  try {
    const result = await syncTranslations({ userId: loaded.userId, access: loaded.access, restaurant: withPlanLanguages(loaded.restaurant, loaded.access), menuId, requestId: getRequestId(request) });
    return result ? corsJson(request, result) : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_sync_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
