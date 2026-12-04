import { corsJson, corsOptions } from "@/lib/cors";
import { allowRestaurantChange, authenticateOwner, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getAccountAccess } from "@/services/account-subscription";
import { createRestaurant, listRestaurantsForUser } from "@/services/restaurant-store";

/** The caller's restaurants, and what their account may do. */
export async function GET(request: Request): Promise<Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  try {
    const [restaurants, access] = await Promise.all([listRestaurantsForUser(owner.userId), getAccountAccess(owner.userId)]);
    return corsJson(request, { restaurants, access });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_list_failed");
  }
}

/** Creates a restaurant; the account's first one starts its trial. */
export async function POST(request: Request): Promise<Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  const limited = await allowRestaurantChange(request, owner.userId);
  if (limited) return limited;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    return corsJson(request, await createRestaurant(owner.userId, parsed.body), { status: 201 });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_create_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
