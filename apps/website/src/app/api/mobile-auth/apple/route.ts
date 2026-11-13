import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

const appleIssuer = "https://appleid.apple.com";
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

function configuredAppleClientId(): string {
  return process.env.APPLE_CLIENT_ID?.trim() || "com.roamenu.app";
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "apple", action: "login", requestId });
  if (!(await allowRequest(rateLimitRules.socialLogin, getClientIdentifier(request)))) {
    return corsJson(request, { code: "rate_limited", error: "Too many sign-in attempts. Try again later." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid Apple sign-in request." }, { status: 400 });
  }

  const identityToken = body && typeof body === "object" && "identityToken" in body && typeof body.identityToken === "string"
    ? body.identityToken.trim()
    : "";
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string"
    ? body.displayName.trim()
    : "";
  if (!identityToken) return corsJson(request, { error: "Apple identity token is required." }, { status: 400 });

  try {
    const { payload } = await jwtVerify(identityToken, appleKeys, {
      issuer: appleIssuer,
      audience: configuredAppleClientId(),
    });
    if (typeof payload.sub !== "string") return corsJson(request, { error: "Apple account information is incomplete." }, { status: 401 });
    const email = typeof payload.email === "string" ? payload.email : null;
    const userId = `apple-${payload.sub}`;
    const safeDisplayName = displayName.length >= 2 && displayName.length <= 80 ? displayName : email?.split("@")[0] || "Apple user";
    const profile = await saveUserProfile(userId, safeDisplayName);
    const token = createMobileAuthToken({ id: userId, name: profile.displayName, email });
    return corsJson(request, { token, profile });
  } catch (error: unknown) {
    logError("mobile_auth_failure", error, { provider: "apple", action: "login", requestId });
    return corsJson(request, { error: "Apple identity token was rejected." }, { status: 401 });
  }
}

export function OPTIONS(request: Request): NextResponse {
  return corsOptions(request);
}