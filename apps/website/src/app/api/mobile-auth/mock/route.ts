import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  if (process.env.NODE_ENV === "production" || process.env.ROAMENU_MOCK_AUTH !== "1") {
    return apiError(request, 404, "not_found", "Mock sign-in is disabled.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid mock sign-in request.");
  }

  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string"
    ? body.displayName.trim().replace(/\s+/g, " ").slice(0, 80)
    : "";
  if (displayName.length < 2) return apiError(request, 400, "invalid_display_name", "Display name must be at least 2 characters.");

  const userId = `mock-${createHash("sha256").update(displayName.toLocaleLowerCase()).digest("hex").slice(0, 24)}`;
  const profile = await saveUserProfile(userId, displayName);
  const token = createMobileAuthToken({ id: userId, name: profile.displayName, email: `${userId}@localhost` });
  return corsJson(request, { token, accessToken: token, profile });
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}
