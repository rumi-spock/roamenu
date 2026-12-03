import { canChangeRestaurants, InvalidMenuError, type AccountAccess, type Restaurant } from "@roamenu/contracts";
import { apiError } from "@/lib/api-error";
import { getRequestId, logError } from "@/lib/observability";
import { getAccountAccess } from "@/services/account-subscription";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import {
  getRestaurantForMember,
  InvalidRestaurantError,
  LanguageLimitError,
  MenuLimitError,
  RestaurantLimitError,
  SubscriptionRequiredError,
} from "@/services/restaurant-store";

// Shared steps of the /api/restaurants routes. Each returns a Response when the request must stop there.

/** Large enough for a 500-dish draft. */
export const maximumRestaurantBodyBytes = 512 * 1024;

export async function authenticateOwner(request: Request): Promise<{ userId: string } | Response> {
  const user = await authenticateMobileRequest(request);
  if (!user) return apiError(request, 401, "authentication_required", "Sign in to manage restaurants.");
  return { userId: user.sub };
}

/** Counts a change against the account's daily cap, which stops runaway clients rather than owners. */
export async function allowRestaurantChange(request: Request, userId: string): Promise<Response | null> {
  if (await allowRequest(rateLimitRules.restaurantChanges, `user:${userId}`)) return null;
  return apiError(request, 429, "rate_limited", "Too many changes today. Try again tomorrow.");
}

export function subscriptionRequired(request: Request, access: AccountAccess): Response {
  return apiError(request, 402, "subscription_required", "Subscribe to change your restaurant.", { access });
}

type LoadedRestaurant = { userId: string; restaurant: Restaurant; access: AccountAccess };

/**
 * Signs in the caller and loads the restaurant they belong to. Restaurants of other accounts answer
 * not_found, as if they didn't exist. With `change`, also requires a trial or subscription and counts
 * the request against the daily cap.
 */
export async function loadRestaurant(request: Request, restaurantId: string, options: { change: boolean }): Promise<LoadedRestaurant | Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  const restaurant = await getRestaurantForMember(owner.userId, restaurantId);
  if (!restaurant) return apiError(request, 404, "not_found", "Restaurant not found.");
  const access = await getAccountAccess(owner.userId);
  if (options.change) {
    if (!canChangeRestaurants(access)) return subscriptionRequired(request, access);
    const limited = await allowRestaurantChange(request, owner.userId);
    if (limited) return limited;
  }
  return { userId: owner.userId, restaurant, access };
}

/** Parses a JSON body of at most `maximumRestaurantBodyBytes`. */
export async function readJsonBody(request: Request): Promise<{ body: unknown } | Response> {
  if (Number(request.headers.get("content-length") ?? 0) > maximumRestaurantBodyBytes) {
    return apiError(request, 413, "menu_too_large", "This menu is too large.");
  }
  const text = await request.text();
  if (Buffer.byteLength(text) > maximumRestaurantBodyBytes) return apiError(request, 413, "menu_too_large", "This menu is too large.");
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid request body.");
  }
}

/** Turns the store's errors into API errors; anything unexpected is logged and answered with server_error. */
export function restaurantErrorResponse(request: Request, error: unknown, event: string): Response {
  if (error instanceof InvalidRestaurantError) return apiError(request, 400, "invalid_restaurant", error.message);
  if (error instanceof InvalidMenuError) return apiError(request, 400, "invalid_menu", error.message);
  if (error instanceof LanguageLimitError) {
    return apiError(request, 400, "language_limit_reached", "Your plan allows fewer languages.", { limit: error.limit });
  }
  if (error instanceof RestaurantLimitError) return apiError(request, 409, "restaurant_limit_reached", "Each subscription covers one restaurant.");
  if (error instanceof MenuLimitError) return apiError(request, 409, "menu_limit_reached", "This restaurant has the most menus allowed.");
  if (error instanceof SubscriptionRequiredError) return apiError(request, 402, "subscription_required", "Subscribe to add a restaurant.");
  logError(event, error, { requestId: getRequestId(request) });
  return apiError(request, 500, "server_error", "Something went wrong. Please try again.");
}
