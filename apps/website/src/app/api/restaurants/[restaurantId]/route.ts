import { corsJson, corsOptions } from "@/lib/cors";
import { invalidateGuestRestaurant } from "@/services/guest-restaurant-cache";
import { loadRestaurant, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { apiError } from "@/lib/api-error";
import { getAccountUsage, reserveUsage } from "@/services/account-usage";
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

/** Body: any of `{ name, currency, guestLanguages }`. Adding guest languages uses language changes (`language_change_limit_reached`). */
export async function PATCH(request: Request, { params }: RestaurantRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  // Each guest language added counts as one of the plan's monthly language changes; removing is free.
  const requested = (parsed.body as { guestLanguages?: unknown } | null)?.guestLanguages;
  const added = Array.isArray(requested)
    ? new Set(requested.filter((language) => typeof language === "string" && language !== loaded.restaurant.sourceLanguage && !loaded.restaurant.guestLanguages.includes(language as never))).size
    : 0;
  let release: () => Promise<void> = async () => undefined;
  if (added > 0) {
    const reservation = await reserveUsage(loaded.userId, loaded.access, "languageChanges", added);
    if (!reservation.allowed) {
      return apiError(request, 429, "language_change_limit_reached", "No language changes left this month.", { limit: reservation.limit, remaining: reservation.remaining });
    }
    release = reservation.release;
  }
  try {
    const restaurant = await updateRestaurant(loaded.restaurant, parsed.body, loaded.access);
    invalidateGuestRestaurant(restaurant.id);
    return corsJson(request, { restaurant });
  } catch (error: unknown) {
    await release();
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
