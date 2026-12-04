import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { appleAudiences } from "@/services/apple-audience";
import { appleNonceMatches } from "@/services/apple-nonce";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { getUserProfile, saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

const appleIssuer = "https://appleid.apple.com";
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "apple", action: "login", requestId });
  if (!(await allowRequest(rateLimitRules.socialLogin, getClientIdentifier(request)))) {
    return apiError(request, 429, "rate_limited", "Too many sign-in attempts. Try again later.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid Apple sign-in request.");
  }

  const identityToken = body && typeof body === "object" && "identityToken" in body && typeof body.identityToken === "string"
    ? body.identityToken.trim()
    : "";
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string"
    ? body.displayName.trim()
    : "";
  const nonce = body && typeof body === "object" && "nonce" in body && typeof body.nonce === "string"
    ? body.nonce.trim()
    : "";
  if (!identityToken) return apiError(request, 400, "invalid_request", "Apple identity token is required.");
  if (nonce.length < 16 || nonce.length > 128) return apiError(request, 400, "invalid_request", "Apple sign-in nonce is required.");

  try {
    const { payload } = await jwtVerify(identityToken, appleKeys, {
      issuer: appleIssuer,
      audience: appleAudiences(),
    });
    if (!appleNonceMatches(nonce, payload.nonce)) {
      logEvent("mobile_auth_failure", { provider: "apple", reason: "nonce_mismatch", requestId });
      return apiError(request, 401, "provider_rejected", "Apple identity token was rejected.");
    }
    if (typeof payload.sub !== "string") return apiError(request, 401, "provider_rejected", "Apple account information is incomplete.");
    const email = typeof payload.email === "string" ? payload.email : null;
    const userId = `apple-${payload.sub}`;
    // Apple sends the name only on the first sign-in, so later sign-ins keep the saved one.
    const safeDisplayName = displayName.length >= 2 && displayName.length <= 80
      ? displayName
      : (await getUserProfile(userId))?.displayName || email?.split("@")[0] || "Apple user";
    const profile = await saveUserProfile(userId, safeDisplayName);
    const token = createMobileAuthToken({ id: userId, name: profile.displayName, email });
    return corsJson(request, { token, accessToken: token, profile });
  } catch (error: unknown) {
    logError("mobile_auth_failure", error, { provider: "apple", action: "login", requestId });
    return apiError(request, 401, "provider_rejected", "Apple identity token was rejected.");
  }
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}