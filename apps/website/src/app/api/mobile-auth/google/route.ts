import { NextResponse } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

type GoogleUserInfo = {
  sub?: unknown;
  email?: unknown;
  name?: unknown;
  verified_email?: unknown;
};

type GoogleTokenInfo = {
  aud?: unknown;
};

function configuredGoogleClientIds(): Set<string> {
  return new Set([
    process.env.GOOGLE_WEB_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
  ].filter((value): value is string => Boolean(value?.trim())).map((value) => value.trim()));
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "google", action: "login", requestId });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid Google sign-in request." }, { status: 400 });
  }

  const accessToken = body && typeof body === "object" && "accessToken" in body && typeof body.accessToken === "string"
    ? body.accessToken.trim()
    : "";
  if (!accessToken) return corsJson(request, { error: "Google access token is required." }, { status: 400 });

  const tokenInfoResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`, { cache: "no-store" });
  if (!tokenInfoResponse.ok) return corsJson(request, { error: "Google token was rejected." }, { status: 401 });
  const tokenInfo = await tokenInfoResponse.json() as GoogleTokenInfo;
  const allowedClientIds = configuredGoogleClientIds();
  if (typeof tokenInfo.aud !== "string" || allowedClientIds.size === 0 || !allowedClientIds.has(tokenInfo.aud)) {
    return corsJson(request, { error: "Google token audience is not configured for Roamenu." }, { status: 401 });
  }

  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) return corsJson(request, { error: "Google token was rejected." }, { status: 401 });

  const user = await response.json() as GoogleUserInfo;
  if (typeof user.sub !== "string" || typeof user.email !== "string" || user.verified_email !== true) {
    return corsJson(request, { error: "Google account information is incomplete." }, { status: 401 });
  }

  const userId = `google-${user.sub}`;
  const displayName = typeof user.name === "string" && user.name.trim().length >= 2 ? user.name : user.email.split("@")[0];
  const profile = await saveUserProfile(userId, displayName);
  const token = createMobileAuthToken({ id: userId, name: profile.displayName, email: user.email });
  return corsJson(request, { token, profile });
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}