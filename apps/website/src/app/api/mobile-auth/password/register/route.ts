import { apiError } from "@/lib/api-error";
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
    return apiError(request, 429, "rate_limited", "Too many sign-up attempts. Try again later.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid registration request.");
  }

  const email = body && typeof body === "object" && "email" in body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body && typeof body === "object" && "password" in body && typeof body.password === "string" ? body.password : "";
  const displayName = body && typeof body === "object" && "displayName" in body && typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (!email || !email.includes("@") || email.length > 254) return apiError(request, 400, "invalid_email", "Enter a valid email address.");
  const passwordError = validatePassword(password);
  if (passwordError) return apiError(request, 400, "invalid_password", passwordError);
  if (displayName.length < 2 || displayName.length > 80) return apiError(request, 400, "invalid_display_name", "Display name must be between 2 and 80 characters.");

  try {
    const account = await createPasswordAccount(email, password);
    const profile = await saveUserProfile(account.userId, displayName);
    const token = createMobileAuthToken({ id: account.userId, email: account.email, name: profile.displayName });
    // `accessToken` is kept for builds released before every sign-in route returned `token`; remove it later.
    return corsJson(request, { token, accessToken: token, profile }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ACCOUNT_EXISTS" || (error && typeof error === "object" && "code" in error && error.code === "23505")) {
      return apiError(request, 409, "account_exists", "An account already exists for this email address.");
    }
    logError("mobile_auth_failure", error, { provider: "password", action: "register", requestId });
    return apiError(request, 500, "server_error", "Unable to create the account.");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
