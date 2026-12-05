import { apiError } from "@/lib/api-error";
import { getRequestId, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { refuseBots, refuseForeignRequest, signedInJson } from "@/lib/web-sign-in";
import { authenticatePasswordAccount } from "@/services/password-auth";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { getUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

function tooManyAttempts(request: Request): Response {
  return apiError(request, 429, "rate_limited", "Too many sign-in attempts. Try again later.");
}

/**
 * Website sign-in with email and password: `{ email, password }` → `{ profile }` and the session cookie.
 * Shares its attempt limits with the apps' sign-in, so using both doesn't double an attacker's guesses.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("web_auth_request", { provider: "password", action: "login", requestId });
  const refused = refuseForeignRequest(request) ?? (await refuseBots(request, requestId));
  if (refused) return refused;
  if (!(await allowRequest(rateLimitRules.passwordLoginClient, getClientIdentifier(request)))) return tooManyAttempts(request);
  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || email.length > 254 || password.length > 1024) {
    return apiError(request, 400, "invalid_credentials", "Email and password are required.");
  }
  if (!(await allowRequest(rateLimitRules.passwordLoginEmail, `email:${email}`))) return tooManyAttempts(request);

  const account = await authenticatePasswordAccount(email, password);
  if (!account) return apiError(request, 401, "invalid_credentials", "The email address or password is incorrect.");
  return signedInJson(request, account.userId, { profile: await getUserProfile(account.userId) });
}
