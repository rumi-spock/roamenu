import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { validatePassword } from "@/services/password-auth";
import { resetPasswordWithToken } from "@/services/password-reset";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

export const runtime = "nodejs";

/** Sets a new password from a reset link (the /reset-password page). Signs the account out everywhere. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "password", action: "reset", requestId });
  if (!(await allowRequest(rateLimitRules.passwordResetClient, getClientIdentifier(request)))) {
    return apiError(request, 429, "rate_limited", "Too many attempts. Try again later.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid reset request.");
  }
  const field = (key: string) => (body && typeof body === "object" && key in body ? (body as Record<string, unknown>)[key] : undefined);
  const token = typeof field("token") === "string" ? (field("token") as string) : "";
  const password = typeof field("password") === "string" ? (field("password") as string) : "";
  if (!token) return apiError(request, 400, "invalid_reset_link", "This reset link is invalid or has expired.");
  const passwordError = validatePassword(password);
  if (passwordError) return apiError(request, 400, "invalid_password", passwordError);

  try {
    if (!(await resetPasswordWithToken(token, password))) {
      return apiError(request, 400, "invalid_reset_link", "This reset link is invalid or has expired.");
    }
  } catch (error) {
    logError("password_reset_failed", error, { requestId });
    return apiError(request, 500, "server_error", "Unable to change the password.");
  }
  logEvent("password_reset_completed", { requestId });
  return corsJson(request, { ok: true });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
