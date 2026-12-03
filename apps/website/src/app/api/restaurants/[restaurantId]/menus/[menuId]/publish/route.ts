import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, restaurantErrorResponse } from "@/lib/restaurant-request";
import { invalidateGuestRestaurant } from "@/services/guest-restaurant-cache";
import { publishMenu } from "@/services/restaurant-store";

type PublishRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** Publishes the saved draft, so guests see it at /r/:restaurantId. */
export async function POST(request: Request, { params }: PublishRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  try {
    const result = await publishMenu(loaded.restaurant.id, menuId);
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
