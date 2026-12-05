import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

// Website sign-in for the owner pages: email and password, Google, Apple, mock (development), sign-out.

const botVerdict = { isBot: false };
vi.mock("botid/server", () => ({
  checkBotId: async () => ({ isHuman: !botVerdict.isBot, isBot: botVerdict.isBot, isVerifiedBot: false, bypassed: false }),
}));
const providerAnswers = {
  google: null as null | { subject: string; email: string | null; name: string | null },
  apple: null as null | { subject: string; email: string | null; name: string | null },
  seen: [] as unknown[],
};
vi.mock("../src/services/web-oauth-providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/services/web-oauth-providers")>()),
  verifyGoogleSignIn: async (input: unknown) => (providerAnswers.seen.push(input), providerAnswers.google),
  verifyAppleSignIn: async (input: unknown) => (providerAnswers.seen.push(input), providerAnswers.apple),
}));

const { POST: login } = await import("../src/app/api/web-auth/password/login/route");
const { POST: register } = await import("../src/app/api/web-auth/password/register/route");
const { POST: resetRequest } = await import("../src/app/api/web-auth/password/reset-request/route");
const { POST: mockSignIn } = await import("../src/app/api/web-auth/mock/route");
const { POST: signOut } = await import("../src/app/api/web-auth/sign-out/route");
const { POST: signOutEverywhere } = await import("../src/app/api/web-auth/sign-out-everywhere/route");
const { GET: googleStart } = await import("../src/app/api/web-auth/google/start/route");
const { GET: googleCallback } = await import("../src/app/api/web-auth/google/callback/route");
const { GET: appleStart } = await import("../src/app/api/web-auth/apple/start/route");
const { POST: appleCallback } = await import("../src/app/api/web-auth/apple/callback/route");
const { GET: listRestaurants } = await import("../src/app/api/restaurants/route");
const { createPasswordAccount } = await import("../src/services/password-auth");
const { authenticateMobileRequest, createMobileAuthToken } = await import("../src/services/mobile-auth-token");
const { getWebSession } = await import("../src/services/web-session");
const { getUserProfile } = await import("../src/services/user-profile-store");

const site = "http://localhost";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  botVerdict.isBot = false;
  providerAnswers.google = null;
  providerAnswers.apple = null;
  providerAnswers.seen.splice(0);
});

function webPost(path: string, body: unknown, { cookie, headers = {}, origin = site }: { cookie?: string; headers?: Record<string, string>; origin?: string } = {}): Request {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Roamenu-Client": "web",
      "Sec-Fetch-Site": "same-origin",
      Origin: origin,
      "X-Forwarded-For": `203.0.113.${Math.floor(Math.random() * 250)}`,
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

/** The session cookie a response sets, as `name=value` for the next request. */
function sessionCookie(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  const match = /((?:__Host-)?roamenu_session=[^;]+)/.exec(header);
  if (!match?.[1]) throw new Error(`No session cookie in: ${header}`);
  return match[1];
}
const tokenOf = (cookie: string) => cookie.split("=")[1] ?? "";

async function signedInAs(cookie: string): Promise<Response> {
  return listRestaurants(new Request(`${site}/api/restaurants`, { headers: { Cookie: cookie, "X-Roamenu-Client": "web", "Sec-Fetch-Site": "same-origin" } }));
}

describe("email and password", () => {
  it("signs up, sets an HttpOnly SameSite cookie, and the cookie signs in", async () => {
    const response = await register(webPost("/api/web-auth/password/register", { email: `new-${randomUUID()}@example.com`, password: "a-long-password-123", displayName: "Ana" }));
    expect(response.status).toBe(201);
    const header = response.headers.get("set-cookie") ?? "";
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=lax/i);
    expect(header).toMatch(/Path=\//);
    await expect(response.json()).resolves.toMatchObject({ profile: { displayName: "Ana" } });
    expect((await signedInAs(sessionCookie(response))).status).toBe(200);
  });

  it("signs in with the right password only, without saying which part was wrong", async () => {
    const email = `owner-${randomUUID()}@example.com`;
    await createPasswordAccount(email, "a-long-password-123");
    const wrong = await login(webPost("/api/web-auth/password/login", { email, password: "not-the-password" }));
    expect(wrong.status).toBe(401);
    await expect(wrong.json()).resolves.toMatchObject({ code: "invalid_credentials" });
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const right = await login(webPost("/api/web-auth/password/login", { email: email.toUpperCase(), password: "a-long-password-123" }));
    expect(right.status).toBe(200);
    expect((await signedInAs(sessionCookie(right))).status).toBe(200);
  });

  it("uses a Secure __Host- cookie over HTTPS", async () => {
    const email = `owner-${randomUUID()}@example.com`;
    await createPasswordAccount(email, "a-long-password-123");
    const response = await login(webPost("/api/web-auth/password/login", { email, password: "a-long-password-123" }, { origin: "https://roamenu.example" }));
    const header = response.headers.get("set-cookie") ?? "";
    expect(header).toMatch(/^__Host-roamenu_session=/);
    expect(header).toMatch(/Secure/i);
  });

  it("refuses sign-ins that another site sends (login CSRF), and bots", async () => {
    const email = `owner-${randomUUID()}@example.com`;
    await createPasswordAccount(email, "a-long-password-123");
    const body = { email, password: "a-long-password-123" };
    const plain = new Request(`${site}/api/web-auth/password/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    expect((await login(plain)).status).toBe(403);
    expect((await login(webPost("/api/web-auth/password/login", body, { headers: { Origin: "https://evil.example" } }))).status).toBe(403);
    botVerdict.isBot = true;
    for (const [route, path] of [[login, "login"], [register, "register"], [resetRequest, "reset-request"]] as const) {
      const response = await route(webPost(`/api/web-auth/password/${path}`, body));
      expect(response.status, path).toBe(403);
      await expect(response.json()).resolves.toMatchObject({ code: "bot_detected" });
    }
  });

  it("shares the per-email attempt limit with the apps' sign-in", async () => {
    const email = `owner-${randomUUID()}@example.com`;
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      statuses.push((await login(webPost("/api/web-auth/password/login", { email, password: "wrong-password-123" }))).status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("mock sign-in", () => {
  it("works in development with ROAMENU_MOCK_AUTH=1, as the same mock user as the apps", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    const response = await mockSignIn(webPost("/api/web-auth/mock", { displayName: "Test Owner" }));
    expect(response.status).toBe(200);
    const session = await getWebSession(tokenOf(sessionCookie(response)));
    expect(session?.userId).toMatch(/^mock-[0-9a-f]{24}$/);
  });

  it("is refused in production, even with ROAMENU_MOCK_AUTH=1, and without the setting", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    vi.stubEnv("NODE_ENV", "production");
    const production = await mockSignIn(webPost("/api/web-auth/mock", { displayName: "Test Owner" }));
    expect(production.status).toBe(404);
    expect(production.headers.get("set-cookie")).toBeNull();
    vi.unstubAllEnvs();
    vi.stubEnv("ROAMENU_MOCK_AUTH", "");
    expect((await mockSignIn(webPost("/api/web-auth/mock", { displayName: "Test Owner" }))).status).toBe(404);
  });
});

describe("signing out", () => {
  it("ends this browser's session", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    const cookie = sessionCookie(await mockSignIn(webPost("/api/web-auth/mock", { displayName: `Owner ${randomUUID()}` })));
    const response = await signOut(webPost("/api/web-auth/sign-out", {}, { cookie }));
    expect(response.headers.get("set-cookie")).toMatch(/Max-Age=0/i);
    expect((await signedInAs(cookie)).status).toBe(401);
  });

  it("everywhere ends other browsers and the apps' tokens too", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    const name = `Owner ${randomUUID()}`;
    const laptop = sessionCookie(await mockSignIn(webPost("/api/web-auth/mock", { displayName: name })));
    const office = sessionCookie(await mockSignIn(webPost("/api/web-auth/mock", { displayName: name })));
    const userId = (await getWebSession(tokenOf(laptop)))!.userId;
    const appToken = createMobileAuthToken({ id: userId });
    vi.setSystemTime(new Date("2026-12-05T12:00:01Z"));
    expect((await signOutEverywhere(webPost("/api/web-auth/sign-out-everywhere", {}, { cookie: laptop }))).status).toBe(200);
    expect((await signedInAs(office)).status).toBe(401);
    const appRequest = new Request(`${site}/api/restaurants`, { headers: { Authorization: `Bearer ${appToken}` } });
    await expect(authenticateMobileRequest(appRequest)).resolves.toBeNull();
  });
});

describe("Google", () => {
  it("is unavailable until the website's Google client is configured", async () => {
    vi.stubEnv("GOOGLE_WEB_CLIENT_ID", "");
    const response = await googleStart(new Request(`${site}/api/web-auth/google/start`));
    expect(response.headers.get("location")).toBe(`${site}/owner/sign-in?error=provider_unavailable`);
  });

  it("goes to Google with state, nonce and PKCE, and signs in the apps' Google account on return", async () => {
    vi.stubEnv("GOOGLE_WEB_CLIENT_ID", "web-client.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_WEB_CLIENT_SECRET", "secret");
    const start = await googleStart(new Request(`${site}/api/web-auth/google/start`));
    const location = new URL(start.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(location.searchParams.get("redirect_uri")).toBe(`${site}/api/web-auth/google/callback`);
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    const state = location.searchParams.get("state") ?? "";
    const attemptCookie = /(roamenu_oauth_google=[^;]+)/.exec(start.headers.get("set-cookie") ?? "")?.[1] ?? "";
    expect(start.headers.get("set-cookie")).toMatch(/HttpOnly/i);

    // An answer for a sign-in this browser didn't start is refused.
    providerAnswers.google = { subject: "123", email: "ana@example.com", name: "Ana García" };
    const forged = await googleCallback(new Request(`${site}/api/web-auth/google/callback?code=abc&state=${state}`));
    expect(forged.headers.get("location")).toBe(`${site}/owner/sign-in?error=provider_rejected`);
    const wrongState = await googleCallback(new Request(`${site}/api/web-auth/google/callback?code=abc&state=other`, { headers: { Cookie: attemptCookie } }));
    expect(wrongState.headers.get("location")).toBe(`${site}/owner/sign-in?error=provider_rejected`);
    expect(providerAnswers.seen).toHaveLength(0);

    const response = await googleCallback(new Request(`${site}/api/web-auth/google/callback?code=abc&state=${state}`, { headers: { Cookie: attemptCookie } }));
    expect(response.headers.get("location")).toBe(`${site}/owner`);
    expect(providerAnswers.seen[0]).toMatchObject({ code: "abc", redirectUri: `${site}/api/web-auth/google/callback` });
    const session = await getWebSession(tokenOf(sessionCookie(response)));
    expect(session?.userId).toBe("google-123");
    await expect(getUserProfile("google-123")).resolves.toMatchObject({ displayName: "Ana García" });
  });

  it("goes back to the sign-in page when Google refuses", async () => {
    vi.stubEnv("GOOGLE_WEB_CLIENT_ID", "web-client.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_WEB_CLIENT_SECRET", "secret");
    const start = await googleStart(new Request(`${site}/api/web-auth/google/start`));
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const attemptCookie = /(roamenu_oauth_google=[^;]+)/.exec(start.headers.get("set-cookie") ?? "")?.[1] ?? "";
    const response = await googleCallback(new Request(`${site}/api/web-auth/google/callback?code=abc&state=${state}`, { headers: { Cookie: attemptCookie } }));
    expect(response.headers.get("location")).toBe(`${site}/owner/sign-in?error=provider_rejected`);
    expect(response.headers.get("set-cookie")).not.toMatch(/roamenu_session=[^;]/);
  });
});

describe("Apple", () => {
  it("posts back to us with a cross-site cookie over HTTPS, and signs in the apps' Apple account", async () => {
    const https = "https://roamenu.example";
    vi.stubEnv("APPLE_WEB_SERVICES_ID", "com.roamenu.web");
    vi.stubEnv("ROAMENU_SITE_URL", https);
    const start = await appleStart(new Request(`${https}/api/web-auth/apple/start`));
    const location = new URL(start.headers.get("location") ?? "");
    expect(location.searchParams.get("response_mode")).toBe("form_post");
    expect(location.searchParams.get("redirect_uri")).toBe(`${https}/api/web-auth/apple/callback`);
    expect(start.headers.get("set-cookie")).toMatch(/^__Host-roamenu_oauth_apple=.*SameSite=none/i);
    const state = location.searchParams.get("state") ?? "";
    const attemptCookie = /(__Host-roamenu_oauth_apple=[^;]+)/.exec(start.headers.get("set-cookie") ?? "")?.[1] ?? "";

    providerAnswers.apple = { subject: "000123.abc", email: "relay@privaterelay.appleid.com", name: null };
    const form = new URLSearchParams({ state, id_token: "header.payload.signature", user: JSON.stringify({ name: { firstName: "Ana", lastName: "García" } }) });
    const response = await appleCallback(new Request(`${https}/api/web-auth/apple/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: attemptCookie, Origin: "https://appleid.apple.com" },
      body: form,
    }));
    expect(response.headers.get("location")).toBe(`${https}/owner`);
    // The nonce Apple got was the hash; the raw one is checked against the token.
    expect(providerAnswers.seen[0]).toMatchObject({ idToken: "header.payload.signature" });
    expect(location.searchParams.get("nonce")).not.toBe((providerAnswers.seen[0] as { rawNonce: string }).rawNonce);
    const session = await getWebSession(tokenOf(sessionCookie(response)));
    expect(session?.userId).toBe("apple-000123.abc");
    await expect(getUserProfile("apple-000123.abc")).resolves.toMatchObject({ displayName: "Ana García" });
  });

  it("refuses a post without this browser's sign-in attempt", async () => {
    vi.stubEnv("APPLE_WEB_SERVICES_ID", "com.roamenu.web");
    providerAnswers.apple = { subject: "999", email: null, name: null };
    const response = await appleCallback(new Request(`${site}/api/web-auth/apple/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ state: "made-up", id_token: "x.y.z" }),
    }));
    expect(response.headers.get("location")).toBe(`${site}/owner/sign-in?error=provider_rejected`);
    expect(providerAnswers.seen).toHaveLength(0);
  });
});
