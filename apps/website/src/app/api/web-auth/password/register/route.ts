import { apiError } from "@/lib/api-error";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { refuseBots, refuseForeignRequest, signedInJson } from "@/lib/web-sign-in";
import { createPasswordAccount, validatePassword } from "@/services/password-auth";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

/**
 * Website sign-up with email and password: `{ email, password, displayName }` → `201 { profile }` and
 * the session cookie. The same account works in the apps. Its email is confirmed later, when the owner
 * first adds a restaurant.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("web_auth_request", { provider: "password", action: "register", requestId });
  const refused = refuseForeignRequest(request) ?? (await refuseBots(request, requestId));
  if (refused) return refused;
  if (!(await allowRequest(rateLimitRules.passwordRegistration, getClientIdentifier(request)))) {
    return apiError(request, 429, "rate_limited", "Too many sign-up attempts. Try again later.");
  }
  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown; displayName?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
  if (!email || !email.includes("@") || email.length > 254) return apiError(request, 400, "invalid_email", "Enter a valid email address.");
  const passwordError = validatePassword(password);
  if (passwordError) return apiError(request, 400, "invalid_password", passwordError);
  if (displayName.length < 2 || displayName.length > 80) return apiError(request, 400, "invalid_display_name", "Display name must be between 2 and 80 characters.");

  try {
    const account = await createPasswordAccount(email, password);
    const profile = await saveUserProfile(account.userId, displayName);
    return signedInJson(request, account.userId, { profile }, 201);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ACCOUNT_EXISTS" || (error && typeof error === "object" && "code" in error && error.code === "23505")) {
      return apiError(request, 409, "account_exists", "An account already exists for this email address.");
    }
    logError("web_auth_failure", error, { provider: "password", action: "register", requestId });
    return apiError(request, 500, "server_error", "Unable to create the account.");
  }
}
