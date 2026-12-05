import { after } from "next/server";
import { apiError } from "@/lib/api-error";
import { corsJson } from "@/lib/cors";
import { logError, logEvent } from "@/lib/observability";
import { passwordResetEmail, passwordResetLink } from "@/lib/password-reset-email";
import { resetLanguage } from "@/lib/password-reset-text";
import { getClientIdentifier } from "@/lib/request-security";
import { canSendEmail, sendEmail, siteUrl } from "@/services/email";
import { createPasswordResetToken } from "@/services/password-reset";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

/**
 * Emails a password reset link (the apps' and the website's "Forgot password?"). The answer is the same
 * whether or not the email has an account, and the lookup and sending happen after the response, so
 * neither the answer nor its timing reveals accounts.
 */
export async function requestPasswordReset(request: Request, requestId: string): Promise<Response> {
  const tooMany = () => apiError(request, 429, "rate_limited", "Too many reset requests. Try again later.");
  if (!(await allowRequest(rateLimitRules.passwordResetRequestClient, getClientIdentifier(request)))) return tooMany();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid reset request.");
  }
  const field = (key: string) => (body && typeof body === "object" && key in body ? (body as Record<string, unknown>)[key] : undefined);
  const rawEmail = field("email");
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (!email || !email.includes("@") || email.length > 254) return apiError(request, 400, "invalid_email", "Enter a valid email address.");
  if (!(await allowRequest(rateLimitRules.passwordResetRequestEmail, `email:${email}`))) return tooMany();

  let site: string;
  try {
    if (!canSendEmail()) throw new Error("RESEND_API_KEY and EMAIL_FROM are not set.");
    site = siteUrl(request);
  } catch (error) {
    logError("password_reset_unavailable", error, { requestId });
    return apiError(request, 503, "email_unavailable", "Password reset emails can't be sent right now.");
  }

  const language = resetLanguage(field("language"));
  after(async () => {
    try {
      const reset = await createPasswordResetToken(email);
      if (!reset) return;
      await sendEmail(passwordResetEmail(reset.email, passwordResetLink(site, reset.token, language), language));
      logEvent("password_reset_email_sent", { requestId });
    } catch (error) {
      logError("password_reset_email_failed", error, { requestId });
    }
  });
  return corsJson(request, { ok: true });
}
