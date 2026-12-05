import type { SharedLanguage } from "@roamenu/shared-utils/translations";
import { emailVerificationTexts } from "@/lib/email-verification-text";
import { linkEmail } from "@/lib/link-email";
import type { Email } from "@/services/email";

/** The token goes after `#`, like reset links, so it stays out of hosting logs and Referer headers. */
export function emailVerificationLink(siteUrl: string, token: string, language: SharedLanguage): string {
  return `${siteUrl}/verify-email?lang=${encodeURIComponent(language)}#token=${encodeURIComponent(token)}`;
}

export function emailVerificationEmail(to: string, link: string, language: SharedLanguage): Email {
  const text = emailVerificationTexts[language];
  return linkEmail({ to, language, subject: text.emailSubject, intro: text.emailIntro, button: text.emailButton, link, notes: [text.emailExpiry, text.emailIgnore] });
}
