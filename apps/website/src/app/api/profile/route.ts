import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError } from "@/lib/observability";
import { deleteUserAccount } from "@/services/account-deletion";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { getUserProfile, saveUserProfile } from "@/services/user-profile-store";

async function getUserId(request: Request): Promise<string | null> {
  return (await authenticateMobileRequest(request))?.sub ?? null;
}

export async function GET(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return corsJson(request, { error: "Authentication required." }, { status: 401 });
  return corsJson(request, { profile: await getUserProfile(userId) });
}

export async function PUT(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return corsJson(request, { error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid profile." }, { status: 400 });
  }
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string" ? body.displayName : "";
  const foodPreferences = body && typeof body === "object" && "foodPreferences" in body ? body.foodPreferences : undefined;
  try {
    return corsJson(request, { profile: await saveUserProfile(userId, displayName, foodPreferences) });
  } catch (error: unknown) {
    return corsJson(request, { error: error instanceof Error ? error.message : "Invalid profile." }, { status: 400 });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const userId = await getUserId(request);
  if (!userId) return corsJson(request, { error: "Authentication required." }, { status: 401 });

  try {
    await deleteUserAccount(userId);
    return corsJson(request, { success: true });
  } catch (error: unknown) {
    logError("account_deletion_failed", error, { requestId: getRequestId(request) });
    return corsJson(request, { error: "Could not delete account data." }, { status: 500 });
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
