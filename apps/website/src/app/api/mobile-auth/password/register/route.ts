import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { createPasswordAccount, validatePassword } from "@/services/password-auth";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "password", action: "register", requestId });
  if (!(await allowRequest(rateLimitRules.passwordRegistration, getClientIdentifier(request)))) {
    return corsJson(request, { code: "rate_limited", error: "Too many sign-up attempts. Try again later." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid registration request." }, { status: 400 });
  }

  const email = body && typeof body === "object" && "email" in body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body && typeof body === "object" && "password" in body && typeof body.password === "string" ? body.password : "";
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (!email || !password || !displayName) return corsJson(request, { error: "Email, password, and display name are required." }, { status: 400 });

  const passwordError = validatePassword(password);
  if (passwordError) return corsJson(request, { error: passwordError }, { status: 400 });
  if (!email.includes("@") || email.length > 254) return corsJson(request, { error: "Enter a valid email address." }, { status: 400 });
  if (displayName.length < 2 || displayName.length > 80) return corsJson(request, { error: "Display name must be between 2 and 80 characters." }, { status: 400 });

  try {
    const account = await createPasswordAccount(email, password);
    const profile = await saveUserProfile(account.userId, displayName);
    const accessToken = createMobileAuthToken({ id: account.userId, email: account.email, name: profile.displayName });
    return corsJson(request, { accessToken, profile }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ACCOUNT_EXISTS" || (error && typeof error === "object" && "code" in error && error.code === "23505")) {
      return corsJson(request, { error: "An account already exists for this email address." }, { status: 409 });
    }
    logError("mobile_auth_failure", error, { provider: "password", action: "register", requestId });
    return corsJson(request, { error: "Unable to create the account." }, { status: 500 });
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
