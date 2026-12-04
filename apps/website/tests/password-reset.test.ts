import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Email } from "../src/services/email";

// Runs after() work straight away; requestReset() waits for it, so the test sees the email the route sends.
const pendingWork: Array<Promise<void>> = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (work: () => Promise<void>) => void pendingWork.push(work()),
}));

const sent: Email[] = [];
vi.mock("../src/services/email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/email")>();
  return { ...actual, sendEmail: async (email: Email) => void sent.push(email) };
});

const { POST: requestResetRoute } = await import("../src/app/api/mobile-auth/password/reset-request/route");
async function requestReset(request: Request): Promise<Response> {
  const response = await requestResetRoute(request);
  await Promise.all(pendingWork.splice(0));
  return response;
}
const { POST: resetPassword } = await import("../src/app/api/mobile-auth/password/reset/route");
const { POST: login } = await import("../src/app/api/mobile-auth/password/login/route");
const { createPasswordAccount } = await import("../src/services/password-auth");
const { authenticateMobileRequest } = await import("../src/services/mobile-auth-token");
const { canSendEmail, siteUrl } = await import("../src/services/email");
const { passwordResetEmail, passwordResetLink } = await import("../src/lib/password-reset-email");
const { passwordResetTexts, passwordResetTextEn } = await import("../src/lib/password-reset-text");

const oldPassword = "old-password-123";
const newPassword = "new-password-456";

function post(path: string, body: unknown, ip = `198.51.100.${Math.floor(Math.random() * 250)}`): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: JSON.stringify(body),
  });
}

function tokenFrom(email: Email): string {
  const link = /https?:\/\/\S+#token=([\w-]+)/.exec(email.text);
  if (!link) throw new Error("No reset link in the email.");
  return link[1];
}

async function newAccount(): Promise<string> {
  const email = `reset-${randomUUID()}@example.com`;
  await createPasswordAccount(email, oldPassword);
  return email;
}

beforeEach(() => {
  sent.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("password reset request", () => {
  it("emails a link in the app's language to an existing account", async () => {
    const email = await newAccount();
    const response = await requestReset(post("/api/mobile-auth/password/reset-request", { email: email.toUpperCase(), language: "es" }));
    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(email);
    expect(sent[0].subject).toBe(passwordResetTexts.es.emailSubject);
    expect(sent[0].text).toContain("http://localhost/reset-password?lang=es#token=");
  });

  it("answers the same for an unknown email and sends nothing", async () => {
    const response = await requestReset(post("/api/mobile-auth/password/reset-request", { email: `nobody-${randomUUID()}@example.com` }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
  });

  it("rejects an invalid email", async () => {
    const response = await requestReset(post("/api/mobile-auth/password/reset-request", { email: "not-an-email" }));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("invalid_email");
  });

  it("limits requests for one address", async () => {
    const email = await newAccount();
    const statuses = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      statuses.push((await requestReset(post("/api/mobile-auth/password/reset-request", { email }))).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it("can't send email in production until Resend is configured", () => {
    expect(canSendEmail()).toBe(true); // development logs emails instead
    vi.stubEnv("VERCEL_ENV", "production");
    expect(canSendEmail()).toBe(false);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Roamenu <no-reply@roamenu.com>");
    expect(canSendEmail()).toBe(true);
  });
});

describe("password reset", () => {
  async function resetToken(email: string): Promise<string> {
    await requestReset(post("/api/mobile-auth/password/reset-request", { email }));
    return tokenFrom(sent[sent.length - 1]);
  }

  it("changes the password once and signs out earlier sessions", async () => {
    const email = await newAccount();
    const loginResponse = await login(post("/api/mobile-auth/password/login", { email, password: oldPassword }));
    const { token: sessionToken } = (await loginResponse.json()) as { token: string };
    const token = await resetToken(email);

    const response = await resetPassword(post("/api/mobile-auth/password/reset", { token, password: newPassword }));
    expect(response.status).toBe(200);
    expect((await login(post("/api/mobile-auth/password/login", { email, password: oldPassword }))).status).toBe(401);
    expect((await login(post("/api/mobile-auth/password/login", { email, password: newPassword }))).status).toBe(200);

    const oldSession = new Request("http://localhost/api/profile", { headers: { Authorization: `Bearer ${sessionToken}` } });
    expect(await authenticateMobileRequest(oldSession)).toBeNull();

    const again = await resetPassword(post("/api/mobile-auth/password/reset", { token, password: "another-password-789" }));
    expect(again.status).toBe(400);
    expect((await again.json()).code).toBe("invalid_reset_link");
  });

  it("only accepts the newest link", async () => {
    const email = await newAccount();
    const first = await resetToken(email);
    const second = await resetToken(email);
    expect((await resetPassword(post("/api/mobile-auth/password/reset", { token: first, password: newPassword }))).status).toBe(400);
    expect((await resetPassword(post("/api/mobile-auth/password/reset", { token: second, password: newPassword }))).status).toBe(200);
  });

  it("rejects an expired link", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const email = await newAccount();
    const token = await resetToken(email);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    const response = await resetPassword(post("/api/mobile-auth/password/reset", { token, password: newPassword }));
    expect((await response.json()).code).toBe("invalid_reset_link");
  });

  it("rejects a short password without using the link", async () => {
    const email = await newAccount();
    const token = await resetToken(email);
    const response = await resetPassword(post("/api/mobile-auth/password/reset", { token, password: "short" }));
    expect((await response.json()).code).toBe("invalid_password");
    expect((await resetPassword(post("/api/mobile-auth/password/reset", { token, password: newPassword }))).status).toBe(200);
  });

  it("rejects unknown tokens", async () => {
    const response = await resetPassword(post("/api/mobile-auth/password/reset", { token: "made-up", password: newPassword }));
    expect((await response.json()).code).toBe("invalid_reset_link");
  });
});

describe("reset links and emails", () => {
  it("never builds links from the Host header outside development", () => {
    const forged = new Request("https://attacker.example/api/mobile-auth/password/reset-request");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_BRANCH_URL", "roamenu-git-preview.vercel.app");
    expect(siteUrl(forged)).toBe("https://roamenu-git-preview.vercel.app");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "roamenu.com");
    expect(siteUrl(forged)).toBe("https://roamenu.com");
    vi.stubEnv("ROAMENU_SITE_URL", "https://example.org/");
    expect(siteUrl(forged)).toBe("https://example.org");
    vi.stubEnv("ROAMENU_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(() => siteUrl(forged)).toThrow();
  });

  it("puts the token after # and writes right-to-left emails for Arabic", () => {
    const link = passwordResetLink("https://roamenu.com", "abc_DEF-123", "ar");
    expect(link).toBe("https://roamenu.com/reset-password?lang=ar#token=abc_DEF-123");
    const email = passwordResetEmail("owner@example.com", link, "ar");
    expect(email.html).toContain('dir="rtl"');
    expect(email.html).toContain(link);
  });

  it("has every text in every language", () => {
    for (const [language, text] of Object.entries(passwordResetTexts)) {
      for (const key of Object.keys(passwordResetTextEn) as Array<keyof typeof passwordResetTextEn>) {
        expect(text[key], `${language}.${key}`).toBeTruthy();
      }
    }
  });
});
