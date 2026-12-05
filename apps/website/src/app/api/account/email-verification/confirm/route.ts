import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { confirmEmailWithToken } from "@/services/email-verification";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

export const runtime = "nodejs";

/** Confirms an email from a link (the /verify-email page): `{ token }`. The link itself is the proof. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  if (!(await allowRequest(rateLimitRules.emailVerificationConfirmClient, getClientIdentifier(request)))) {
    return apiError(request, 429, "rate_limited", "Too many attempts. Try again later.");
  }
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  try {
    if (!(await confirmEmailWithToken(token))) {
      return apiError(request, 400, "invalid_verification_link", "This link is invalid or has expired.");
    }
  } catch (error) {
    logError("email_verification_confirm_failed", error, { requestId });
    return apiError(request, 500, "server_error", "Unable to confirm the email.");
  }
  logEvent("email_verification_confirmed", { requestId });
  return corsJson(request, { ok: true });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
