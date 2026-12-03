import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, withPlanLanguages, restaurantErrorResponse } from "@/lib/restaurant-request";
import { invalidateGuestRestaurant } from "@/services/guest-restaurant-cache";
import { publishMenu } from "@/services/restaurant-store";
import { publishedTranslations } from "@/services/restaurant-translations";

type PublishRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** Publishes the saved draft with its current translations, so guests see it at /r/:restaurantId. */
export async function POST(request: Request, { params }: PublishRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  try {
    // Current translations only: anything out of date shows guests the original until the next sync.
    const translations = await publishedTranslations(withPlanLanguages(loaded.restaurant, loaded.access), menuId);
    const result = await publishMenu(loaded.restaurant.id, menuId, translations);
    if (!result) return apiError(request, 404, "not_found", "Menu not found.");
    invalidateGuestRestaurant(loaded.restaurant.id);
    return corsJson(request, result);
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_publish_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
