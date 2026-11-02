import { corsJson, corsOptions } from "@/lib/cors";
import { getMobileTokenFromRequest } from "@/services/mobile-auth-token";
import { deleteUserAccountData, getUserProfile, saveUserProfile } from "@/services/user-profile-store";

function getUserId(request: Request): string | null {
  return getMobileTokenFromRequest(request)?.sub ?? null;
}

export async function GET(request: Request): Promise<Response> {
  const userId = getUserId(request);
  if (!userId) return corsJson(request, { error: "Authentication required." }, { status: 401 });
  return corsJson(request, { profile: await getUserProfile(userId) });
}

export async function PUT(request: Request): Promise<Response> {
  const userId = getUserId(request);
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
  const userId = getUserId(request);
  if (!userId) return corsJson(request, { error: "Authentication required." }, { status: 401 });

  try {
    await deleteUserAccountData(userId);
    return corsJson(request, { success: true });
  } catch (error: unknown) {
    return corsJson(request, { error: error instanceof Error ? error.message : "Could not delete account data." }, { status: 500 });
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
