import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, withPlanLanguages, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getTranslationStatus } from "@/services/restaurant-translations";

type TranslationsRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** Every translation of the menu, its state, and what Sync would do. See MenuTranslationStatus. */
export async function GET(request: Request, { params }: TranslationsRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: false });
  if (loaded instanceof Response) return loaded;
  try {
    const status = await getTranslationStatus(withPlanLanguages(loaded.restaurant, loaded.access), menuId);
    return status ? corsJson(request, status) : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_translations_read_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
