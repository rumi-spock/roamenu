import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { queueEmailVerification } from "@/lib/email-verification-request";
import { getRequestId } from "@/lib/observability";
import { resetLanguage } from "@/lib/password-reset-text";
import { authenticateRequest } from "@/lib/request-auth";
import { isEmailVerified } from "@/services/email-verification";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

export const runtime = "nodejs";

async function signedInUser(request: Request): Promise<{ userId: string } | Response> {
  const user = await authenticateRequest(request);
  if (user === "forbidden") return apiError(request, 403, "forbidden", "This request isn't allowed from here.");
  if (!user) return apiError(request, 401, "authentication_required", "Sign in first.");
  return user;
}

/** Whether the signed-in account's email is confirmed: `{ verified }`. */
export async function GET(request: Request): Promise<Response> {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  return corsJson(request, { verified: await isEmailVerified(user.userId) });
}

/**
 * Emails the signed-in account a confirmation link, in `language` (optional). Answers `{ verified: true }`
 * when there is nothing to confirm, otherwise `{ verified: false, sent: true }`.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  if (await isEmailVerified(user.userId)) return corsJson(request, { verified: true });
  if (!(await allowRequest(rateLimitRules.emailVerificationUser, `user:${user.userId}`))) {
    return apiError(request, 429, "rate_limited", "Too many confirmation emails. Try again later.");
  }
  const body = (await request.json().catch(() => null)) as { language?: unknown } | null;
  if (!queueEmailVerification(request, user.userId, resetLanguage(body?.language), requestId)) {
    return apiError(request, 503, "email_unavailable", "Confirmation emails can't be sent right now.");
  }
  return corsJson(request, { verified: false, sent: true });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
