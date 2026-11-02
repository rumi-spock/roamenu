import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  if (process.env.NODE_ENV === "production" || process.env.ROAMENU_MOCK_AUTH !== "1") {
    return corsJson(request, { error: "Mock sign-in is disabled." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid mock sign-in request." }, { status: 400 });
  }

  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string"
    ? body.displayName.trim().replace(/\s+/g, " ").slice(0, 80)
    : "";
  if (displayName.length < 2) return corsJson(request, { error: "Display name must be at least 2 characters." }, { status: 400 });

  const userId = `mock-${createHash("sha256").update(displayName.toLocaleLowerCase()).digest("hex").slice(0, 24)}`;
  const profile = await saveUserProfile(userId, displayName);
  const token = createMobileAuthToken({ id: userId, name: profile.displayName, email: `${userId}@localhost` });
  return corsJson(request, { token, profile });
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}
