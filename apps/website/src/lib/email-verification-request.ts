import { after } from "next/server";
import type { SharedLanguage } from "@roamenu/shared-utils/translations";
import { emailVerificationEmail, emailVerificationLink } from "@/lib/email-verification-email";
import { logError, logEvent } from "@/lib/observability";
import { canSendEmail, sendEmail, siteUrl } from "@/services/email";
import { createEmailVerificationToken } from "@/services/email-verification";

/**
 * Sends a confirmation link to a password account that still needs one, after the response is sent.
 * Returns false when email can't be sent here (no Resend settings in production, or no site address).
 */
export function queueEmailVerification(request: Request, userId: string, language: SharedLanguage, requestId: string): boolean {
  let site: string;
  try {
    if (!canSendEmail()) throw new Error("RESEND_API_KEY and EMAIL_FROM are not set.");
    site = siteUrl(request);
  } catch (error) {
    logError("email_verification_unavailable", error, { requestId });
    return false;
  }
  after(async () => {
    try {
      const verification = await createEmailVerificationToken(userId);
      if (!verification) return;
      await sendEmail(emailVerificationEmail(verification.email, emailVerificationLink(site, verification.token, language), language));
      logEvent("email_verification_sent", { requestId });
    } catch (error) {
      logError("email_verification_failed", error, { requestId });
    }
  });
  return true;
}
