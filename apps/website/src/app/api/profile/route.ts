import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError } from "@/lib/observability";
import { deleteUserAccount } from "@/services/account-deletion";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { countOwnedRestaurants } from "@/services/restaurant-store";
import { getUserProfile, InvalidProfileError, saveUserProfile } from "@/services/user-profile-store";

async function getUserId(request: Request): Promise<string | null> {
  return (await authenticateMobileRequest(request))?.sub ?? null;
}

function authenticationRequired(request: Request): Response {
  return apiError(request, 401, "authentication_required", "Authentication required.");
}

export async function GET(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return authenticationRequired(request);
  return corsJson(request, { profile: await getUserProfile(userId) });
}

export async function PUT(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return authenticationRequired(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid profile.");
  }
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string" ? body.displayName : "";
  const foodPreferences = body && typeof body === "object" && "foodPreferences" in body ? body.foodPreferences : undefined;
  try {
    return corsJson(request, { profile: await saveUserProfile(userId, displayName, foodPreferences) });
  } catch (error: unknown) {
    if (error instanceof InvalidProfileError) return apiError(request, 400, "invalid_display_name", error.message);
    logError("profile_save_failed", error, { requestId: getRequestId(request) });
    return apiError(request, 500, "server_error", "Unable to save your profile.");
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return authenticationRequired(request);

  try {
    const ownedRestaurants = await countOwnedRestaurants(userId);
    if (ownedRestaurants > 0) {
      return apiError(request, 409, "owns_restaurants", "Delete your restaurants in Roamenu Biz before deleting your account.", { restaurants: ownedRestaurants });
    }
    await deleteUserAccount(userId);
    return corsJson(request, { success: true });
  } catch (error: unknown) {
    logError("account_deletion_failed", error, { requestId: getRequestId(request) });
    return apiError(request, 500, "server_error", "Could not delete account data.");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
