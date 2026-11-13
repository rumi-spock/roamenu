import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { createMobileAuthToken } from "@/services/mobile-auth-token";
import { authenticatePasswordAccount } from "@/services/password-auth";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { getUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

function tooManyAttempts(request: Request): Response {
  return corsJson(request, { code: "rate_limited", error: "Too many sign-in attempts. Try again later." }, { status: 429 });
}

export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "password", action: "login", requestId });
  if (!(await allowRequest(rateLimitRules.passwordLoginClient, getClientIdentifier(request)))) return tooManyAttempts(request);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid sign-in request." }, { status: 400 });
  }

  const email = body && typeof body === "object" && "email" in body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body && typeof body === "object" && "password" in body && typeof body.password === "string" ? body.password : "";
  if (!email || !password) return corsJson(request, { error: "Email and password are required." }, { status: 400 });
  if (!(await allowRequest(rateLimitRules.passwordLoginEmail, `email:${email}`))) return tooManyAttempts(request);

  const account = await authenticatePasswordAccount(email, password);
  if (!account) return corsJson(request, { error: "The email address or password is incorrect." }, { status: 401 });

  const profile = await getUserProfile(account.userId);
  const accessToken = createMobileAuthToken({ id: account.userId, email: account.email, name: profile?.displayName });
  return corsJson(request, { accessToken, profile });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
