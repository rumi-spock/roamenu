import type { SharedLanguage } from "@roamenu/shared-utils/translations";
import { textDirection } from "@/lib/shared-menu-view";
import type { Email } from "@/services/email";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

type LinkEmail = { to: string; language: SharedLanguage; subject: string; intro: string; button: string; link: string; notes: string[] };

/** A short email with one button (password reset, email confirmation), as HTML and plain text. */
export function linkEmail({ to, language, subject, intro, button, link, notes }: LinkEmail): Email {
  const direction = textDirection(language);
  const noteHtml = notes
    .map((note, index) => `    <p style="margin:0 0 ${index === notes.length - 1 ? 0 : 12}px;font-size:14px;line-height:1.5;color:#475569">${escapeHtml(note)}</p>`)
    .join("\n");
  const html = `<!doctype html>
<html lang="${language}" dir="${direction}">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#0f766e">Roamenu</p>
    <p style="margin:0 0 24px;font-size:16px;line-height:1.5">${escapeHtml(intro)}</p>
    <p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(button)}</a></p>
${noteHtml}
  </div>
</body>
</html>`;
  const plain = [intro, "", `${button}:`, link, "", ...notes].join("\n");
  return { to, subject, html, text: plain };
}
