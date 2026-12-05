import { isProductionEnvironment } from "@/services/environment";

export type Email = { to: string; subject: string; html: string; text: string };

const resendEndpoint = "https://api.resend.com/emails";
const sendTimeoutMs = 10_000;

function setting(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

/**
 * Whether email can be sent. Without RESEND_API_KEY, development logs emails to the console instead
 * (see sendEmail), so password resets can be tried locally; production refuses (email_unavailable).
 */
export function canSendEmail(): boolean {
  return Boolean(setting("RESEND_API_KEY") && setting("EMAIL_FROM")) || !isProductionEnvironment();
}

/** Sends through Resend (https://resend.com/docs/api-reference/emails/send-email). Throws on failure. */
export async function sendEmail(email: Email): Promise<void> {
  const apiKey = setting("RESEND_API_KEY");
  const from = setting("EMAIL_FROM");
  if (!apiKey || !from) {
    if (isProductionEnvironment()) throw new Error("RESEND_API_KEY and EMAIL_FROM are required to send email.");
    console.info(`[email not sent: RESEND_API_KEY or EMAIL_FROM is unset]\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`);
    return;
  }
  const response = await fetch(resendEndpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
    signal: AbortSignal.timeout(sendTimeoutMs),
  });
  if (!response.ok) {
    // Resend's error body names the problem (for example an unverified domain); it never contains the email.
    throw new Error(`Resend answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
}

/**
 * The website's own address, for links in emails. Never taken from the request's Host header in
 * production or preview, which a caller could forge to send a reset link to their own site.
 */
export function siteUrl(request: Request): string {
  const configured = setting("ROAMENU_SITE_URL");
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.VERCEL_ENV === "production" && setting("VERCEL_PROJECT_PRODUCTION_URL")) {
    return `https://${setting("VERCEL_PROJECT_PRODUCTION_URL")}`;
  }
  if (process.env.VERCEL_ENV === "preview" && setting("VERCEL_BRANCH_URL")) return `https://${setting("VERCEL_BRANCH_URL")}`;
  if (isProductionEnvironment() || process.env.VERCEL_ENV) throw new Error("ROAMENU_SITE_URL is required here to build email links.");
  return new URL(request.url).origin;
}
