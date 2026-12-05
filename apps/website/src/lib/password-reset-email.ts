import type { SharedLanguage } from "@roamenu/shared-utils/translations";
import { passwordResetTexts } from "@/lib/password-reset-text";
import { linkEmail } from "@/lib/link-email";
import type { Email } from "@/services/email";

/**
 * The link goes to /reset-password with the token after `#`: browsers never send that part to a server,
 * so the token stays out of hosting logs and Referer headers. The page reads it with JavaScript.
 */
export function passwordResetLink(siteUrl: string, token: string, language: SharedLanguage): string {
  return `${siteUrl}/reset-password?lang=${encodeURIComponent(language)}#token=${encodeURIComponent(token)}`;
}

export function passwordResetEmail(to: string, link: string, language: SharedLanguage): Email {
  const text = passwordResetTexts[language];
  return linkEmail({ to, language, subject: text.emailSubject, intro: text.emailIntro, button: text.emailButton, link, notes: [text.emailExpiry, text.emailIgnore] });
}
