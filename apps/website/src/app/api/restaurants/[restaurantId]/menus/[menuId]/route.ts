import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { deleteMenu, renameMenu } from "@/services/restaurant-store";

type MenuRouteProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** Body: `{ name }`. */
export async function PATCH(request: Request, { params }: MenuRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const menu = await renameMenu(loaded.restaurant.id, menuId, parsed.body);
    return menu ? corsJson(request, { menu }) : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_rename_failed");
  }
}

export async function DELETE(request: Request, { params }: MenuRouteProps): Promise<Response> {
  const { restaurantId, menuId } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  try {
    return (await deleteMenu(loaded.restaurant.id, menuId))
      ? corsJson(request, { success: true })
      : apiError(request, 404, "not_found", "Menu not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_menu_delete_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
