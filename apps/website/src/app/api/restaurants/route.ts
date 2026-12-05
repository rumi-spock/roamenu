import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { queueEmailVerification } from "@/lib/email-verification-request";
import { getRequestId } from "@/lib/observability";
import { resetLanguage } from "@/lib/password-reset-text";
import { allowRestaurantChange, authenticateOwner, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getAccountAccess } from "@/services/account-subscription";
import { isEmailVerified } from "@/services/email-verification";
import { recordRestaurantChange } from "@/services/restaurant-changes";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { createRestaurant, listRestaurantsForUser } from "@/services/restaurant-store";

/** The caller's restaurants, what their account may do, and whether its email is confirmed (needed to create one). */
export async function GET(request: Request): Promise<Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  try {
    const [restaurants, access, emailVerified] = await Promise.all([
      listRestaurantsForUser(owner.userId),
      getAccountAccess(owner.userId),
      isEmailVerified(owner.userId),
    ]);
    return corsJson(request, { restaurants, access, emailVerified });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_list_failed");
  }
}

/**
 * Creates a restaurant; the account's first one starts its trial. Password accounts must have confirmed
 * their email first (403 email_not_verified, with `emailSent` when a link was just emailed), so nobody
 * can run a restaurant under someone else's address. `interfaceLanguage` (optional) picks the email's language.
 */
export async function POST(request: Request): Promise<Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  if (!(await isEmailVerified(owner.userId))) {
    // The link is sent here, the first time it's needed, so people who only use the guest app never get one.
    const parsedLanguage = (await request.clone().json().catch(() => null)) as { interfaceLanguage?: unknown } | null;
    const emailSent = (await allowRequest(rateLimitRules.emailVerificationUser, `user:${owner.userId}`))
      && queueEmailVerification(request, owner.userId, resetLanguage(parsedLanguage?.interfaceLanguage), getRequestId(request));
    return apiError(request, 403, "email_not_verified", "Confirm your email address before adding a restaurant.", { emailSent });
  }
  const limited = await allowRestaurantChange(request, owner.userId);
  if (limited) return limited;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const created = await createRestaurant(owner.userId, parsed.body);
    await recordRestaurantChange({ restaurantId: created.restaurant.id, userId: owner.userId, client: owner.client, action: "POST /api/restaurants" });
    return corsJson(request, created, { status: 201 });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_create_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
