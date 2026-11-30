import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

type GoogleUserInfo = {
  sub?: unknown;
  email?: unknown;
  name?: unknown;
  email_verified?: unknown;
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
  if (!(await allowRequest(rateLimitRules.socialLogin, getClientIdentifier(request)))) {
    return apiError(request, 429, "rate_limited", "Too many sign-in attempts. Try again later.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid Google sign-in request.");
  }

  const accessToken = body && typeof body === "object" && "accessToken" in body && typeof body.accessToken === "string"
    ? body.accessToken.trim()
    : "";
  if (!accessToken) return apiError(request, 400, "invalid_request", "Google access token is required.");

  const tokenInfoResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`, { cache: "no-store" });
  if (!tokenInfoResponse.ok) {
    logEvent("mobile_auth_failure", { provider: "google", reason: "token_rejected", requestId, status: tokenInfoResponse.status });
    return apiError(request, 401, "provider_rejected", "Google token was rejected.");
  }
  const tokenInfo = await tokenInfoResponse.json() as GoogleTokenInfo;
  const allowedClientIds = configuredGoogleClientIds();
  if (typeof tokenInfo.aud !== "string" || allowedClientIds.size === 0 || !allowedClientIds.has(tokenInfo.aud)) {
    logEvent("mobile_auth_failure", {
      provider: "google",
      reason: "token_audience_not_configured",
      requestId,
      tokenAudience: typeof tokenInfo.aud === "string" ? tokenInfo.aud : "missing",
      configuredClientCount: allowedClientIds.size,
    });
    return apiError(request, 401, "provider_rejected", "Google token audience is not configured for Roamenu.");
  }

  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    logEvent("mobile_auth_failure", { provider: "google", reason: "userinfo_rejected", requestId, status: response.status });
    return apiError(request, 401, "provider_rejected", "Google token was rejected.");
  }

  const user = await response.json() as GoogleUserInfo;
  const emailVerified = user.email_verified === true || user.verified_email === true;
  if (typeof user.sub !== "string" || typeof user.email !== "string" || !emailVerified) {
    return apiError(request, 401, "provider_rejected", "Google account information is incomplete.");
  }

  const userId = `google-${user.sub}`;
  const displayName = typeof user.name === "string" && user.name.trim().length >= 2 ? user.name : user.email.split("@")[0];
  const profile = await saveUserProfile(userId, displayName);
  const token = createMobileAuthToken({ id: userId, name: profile.displayName, email: user.email });
  return corsJson(request, { token, accessToken: token, profile });
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}