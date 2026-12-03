import { corsJson, corsOptions } from "@/lib/cors";
import { invalidateGuestRestaurant } from "@/services/guest-restaurant-cache";
import { loadRestaurant, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getAccountUsage } from "@/services/account-usage";
import { deleteRestaurant, listMenus, updateRestaurant } from "@/services/restaurant-store";

type RestaurantRouteProps = { params: Promise<{ restaurantId: string }> };

export async function GET(request: Request, { params }: RestaurantRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: false });
  if (loaded instanceof Response) return loaded;
  try {
    const [menus, usage] = await Promise.all([listMenus(loaded.restaurant.id), getAccountUsage(loaded.userId, loaded.access)]);
    return corsJson(request, { restaurant: loaded.restaurant, menus, access: loaded.access, usage });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_read_failed");
  }
}

/** Body: any of `{ name, currency, guestLanguages }`. */
export async function PATCH(request: Request, { params }: RestaurantRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const restaurant = await updateRestaurant(loaded.restaurant, parsed.body, loaded.access);
    invalidateGuestRestaurant(restaurant.id);
    return corsJson(request, { restaurant });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_update_failed");
  }
}

/** Deletes the restaurant and everything in it. Allowed without a subscription, so an owner can always leave. */
export async function DELETE(request: Request, { params }: RestaurantRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: false });
  if (loaded instanceof Response) return loaded;
  try {
    await deleteRestaurant(loaded.restaurant.id);
    invalidateGuestRestaurant(loaded.restaurant.id);
    return corsJson(request, { success: true });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_delete_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
