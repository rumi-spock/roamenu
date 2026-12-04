import type { SharedLanguage } from "@roamenu/shared-utils/translations";
import { passwordResetTexts } from "@/lib/password-reset-text";
import { textDirection } from "@/lib/shared-menu-view";
import type { Email } from "@/services/email";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/**
 * The link goes to /reset-password with the token after `#`: browsers never send that part to a server,
 * so the token stays out of hosting logs and Referer headers. The page reads it with JavaScript.
 */
export function passwordResetLink(siteUrl: string, token: string, language: SharedLanguage): string {
  return `${siteUrl}/reset-password?lang=${encodeURIComponent(language)}#token=${encodeURIComponent(token)}`;
}

export function passwordResetEmail(to: string, link: string, language: SharedLanguage): Email {
  const text = passwordResetTexts[language];
  const direction = textDirection(language);
  const html = `<!doctype html>
<html lang="${language}" dir="${direction}">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#0f766e">Roamenu</p>
    <p style="margin:0 0 24px;font-size:16px;line-height:1.5">${escapeHtml(text.emailIntro)}</p>
    <p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(text.emailButton)}</a></p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#475569">${escapeHtml(text.emailExpiry)}</p>
    <p style="margin:0;font-size:14px;line-height:1.5;color:#475569">${escapeHtml(text.emailIgnore)}</p>
  </div>
</body>
</html>`;
  const plain = [text.emailIntro, "", `${text.emailButton}:`, link, "", text.emailExpiry, text.emailIgnore].join("\n");
  return { to, subject: text.emailSubject, html, text: plain };
}
