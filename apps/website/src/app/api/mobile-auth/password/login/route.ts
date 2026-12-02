import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { authenticatePasswordAccount } from "@/services/password-auth";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { getUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

function tooManyAttempts(request: Request): Response {
  return apiError(request, 429, "rate_limited", "Too many sign-in attempts. Try again later.");
}

export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "password", action: "login", requestId });
  if (!(await allowRequest(rateLimitRules.passwordLoginClient, getClientIdentifier(request)))) return tooManyAttempts(request);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid sign-in request.");
  }

  const email = body && typeof body === "object" && "email" in body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body && typeof body === "object" && "password" in body && typeof body.password === "string" ? body.password : "";
  if (!email || !password) return apiError(request, 400, "invalid_credentials", "Email and password are required.");
  if (!(await allowRequest(rateLimitRules.passwordLoginEmail, `email:${email}`))) return tooManyAttempts(request);

  const account = await authenticatePasswordAccount(email, password);
  if (!account) return apiError(request, 401, "invalid_credentials", "The email address or password is incorrect.");

  const profile = await getUserProfile(account.userId);
  const token = createMobileAuthToken({ id: account.userId, email: account.email, name: profile?.displayName });
  // `accessToken` is kept for builds released before every sign-in route returned `token`; remove it later.
  return corsJson(request, { token, accessToken: token, profile });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
