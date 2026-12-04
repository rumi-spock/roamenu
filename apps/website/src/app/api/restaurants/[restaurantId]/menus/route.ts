import { corsJson, corsOptions } from "@/lib/cors";
import { invalidateGuestRestaurant } from "@/services/guest-restaurant-cache";
import { loadRestaurant, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { createMenu, listMenus, reorderMenus } from "@/services/restaurant-store";

type MenusRouteProps = { params: Promise<{ restaurantId: string }> };

export async function GET(request: Request, { params }: MenusRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: false });
  if (loaded instanceof Response) return loaded;
  try {
    return corsJson(request, { menus: await listMenus(loaded.restaurant.id) });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menus_read_failed");
  }
}

/** Body: `{ name }`. Adds an empty menu after the others. */
export async function POST(request: Request, { params }: MenusRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    return corsJson(request, { menu: await createMenu(loaded.restaurant.id, parsed.body) }, { status: 201 });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_create_failed");
  }
}

/** Body: `{ menuIds }`, every menu once, in the new order. */
export async function PUT(request: Request, { params }: MenusRouteProps): Promise<Response> {
  const loaded = await loadRestaurant(request, (await params).restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const menus = await reorderMenus(loaded.restaurant.id, parsed.body);
    invalidateGuestRestaurant(loaded.restaurant.id);
    return corsJson(request, { menus });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menus_reorder_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
