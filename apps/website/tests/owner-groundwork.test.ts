import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Email } from "../src/services/email";

// The server side of the website's owner pages: web sessions and the checks that come with cookies,
// email confirmation before owning a restaurant, draft versions, the change log and cache headers.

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

const { GET: listRestaurantsRoute, POST: createRestaurantRoute } = await import("../src/app/api/restaurants/route");
const { POST: createMenuRoute } = await import("../src/app/api/restaurants/[restaurantId]/menus/route");
const { GET: getDraftRoute, PUT: putDraftRoute } = await import("../src/app/api/restaurants/[restaurantId]/menus/[menuId]/draft/route");
const { GET: verificationStatusRoute, POST: sendVerificationRoute } = await import("../src/app/api/account/email-verification/route");
const { POST: confirmVerificationRoute } = await import("../src/app/api/account/email-verification/confirm/route");
const { createMobileAuthToken } = await import("../src/services/mobile-auth-token");
const { createPasswordAccount } = await import("../src/services/password-auth");
const { createPasswordResetToken, resetPasswordWithToken } = await import("../src/services/password-reset");
const { createEmailVerificationToken, confirmEmailWithToken, isEmailVerified } = await import("../src/services/email-verification");
const { createWebSession, getWebSession, deleteExpiredWebSessions, webSessionIdleSeconds, webSessionLifetimeSeconds } = await import("../src/services/web-session");
const { revokeUserTokens } = await import("../src/services/token-revocation-store");
const { listRestaurantChanges } = await import("../src/services/restaurant-changes");
const { createRestaurant } = await import("../src/services/restaurant-store");

const site = "http://localhost";

afterEach(() => {
  vi.useRealTimers();
  sent.splice(0);
});

async function settle(response: Response | Promise<Response>): Promise<Response> {
  const result = await response;
  await Promise.all(pendingWork.splice(0));
  return result;
}

type RequestOptions = { method?: string; body?: unknown; token?: string; cookie?: string; headers?: Record<string, string> };
function request(path: string, { method = "GET", body, token, cookie, headers = {} }: RequestOptions = {}): Request {
  return new Request(`${site}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": `198.51.100.${Math.floor(Math.random() * 250)}`,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: `roamenu_session=${cookie}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
/** What the owner pages send: the cookie, the web header, and the browser's same-origin markers. */
function webRequest(path: string, cookie: string, options: Omit<RequestOptions, "cookie"> = {}): Request {
  return request(path, { ...options, cookie, headers: { "X-Roamenu-Client": "web", "Sec-Fetch-Site": "same-origin", Origin: site, ...options.headers } });
}
const params = <T extends Record<string, string>>(values: T) => ({ params: Promise.resolve(values) });

function googleUser(): string {
  return `google-${randomUUID()}`;
}

describe("web sessions", () => {
  it("sign the owner in with the cookie on requests from our pages", async () => {
    const userId = googleUser();
    const { token } = await createWebSession(userId);
    const response = await listRestaurantsRoute(webRequest("/api/restaurants", token));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ restaurants: [], emailVerified: true });
  });

  it("refuse the cookie on requests that don't prove they come from our pages (CSRF)", async () => {
    const { token } = await createWebSession(googleUser());
    // No X-Roamenu-Client header: a plain form post or image request from another site.
    expect((await listRestaurantsRoute(request("/api/restaurants", { cookie: token }))).status).toBe(403);
    // Another site's page, even with the header (a browser would have asked first, and been refused).
    expect((await listRestaurantsRoute(webRequest("/api/restaurants", token, { headers: { Origin: "https://evil.example" } }))).status).toBe(403);
    expect((await listRestaurantsRoute(webRequest("/api/restaurants", token, { headers: { "Sec-Fetch-Site": "cross-site" } }))).status).toBe(403);
    const refused = await createRestaurantRoute(webRequest("/api/restaurants", token, { method: "POST", body: { name: "Casa" }, headers: { Origin: "https://evil.example" } }));
    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toMatchObject({ code: "forbidden" });
  });

  it("judge a request with an Authorization header by that header alone", async () => {
    const { token } = await createWebSession(googleUser());
    const response = await listRestaurantsRoute(webRequest("/api/restaurants", token, { token: "not-a-real-token" }));
    expect(response.status).toBe(401);
  });

  it("end when the account's tokens are revoked (password reset, sign out everywhere, deletion)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T10:00:00Z"));
    const userId = googleUser();
    const { token } = await createWebSession(userId);
    expect(await getWebSession(token)).toMatchObject({ userId });
    await revokeUserTokens(userId, Math.floor(Date.now() / 1000), null);
    expect(await getWebSession(token)).toBeNull();
    // A sign-in after the revocation works.
    vi.setSystemTime(new Date("2026-12-05T10:00:05Z"));
    const later = await createWebSession(userId);
    expect(await getWebSession(later.token)).toMatchObject({ userId });
  });

  it("end after a quiet spell, and after their lifetime however busy", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-05T10:00:00Z").getTime();
    vi.setSystemTime(start);
    const idle = await createWebSession(googleUser());
    const busy = await createWebSession(googleUser());
    vi.setSystemTime(start + (webSessionIdleSeconds - 60) * 1000);
    expect(await getWebSession(busy.token)).not.toBeNull();
    vi.setSystemTime(start + (webSessionIdleSeconds + 60) * 1000);
    expect(await getWebSession(idle.token)).toBeNull();
    // Used every few hours, the busy session still ends at its lifetime.
    for (let hours = 10; hours * 3600 < webSessionLifetimeSeconds; hours += 10) {
      vi.setSystemTime(start + hours * 3600 * 1000);
      expect(await getWebSession(busy.token)).not.toBeNull();
    }
    vi.setSystemTime(start + (webSessionLifetimeSeconds + 1) * 1000);
    expect(await getWebSession(busy.token)).toBeNull();
    expect(await deleteExpiredWebSessions()).toBeGreaterThanOrEqual(0);
  });

  it("ignore unknown and oversized tokens", async () => {
    expect(await getWebSession("unknown")).toBeNull();
    expect(await getWebSession("x".repeat(500))).toBeNull();
  });
});

describe("email confirmation", () => {
  async function passwordUser() {
    const account = await createPasswordAccount(`owner-${randomUUID()}@example.com`, "a-long-password-123");
    return { ...account, token: createMobileAuthToken({ id: account.userId, email: account.email }) };
  }

  it("is needed before a password account adds a restaurant, and the link is sent then", async () => {
    const owner = await passwordUser();
    const refused = await settle(createRestaurantRoute(request("/api/restaurants", { method: "POST", token: owner.token, body: { name: "Casa", sourceLanguage: "es", interfaceLanguage: "es" } })));
    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toMatchObject({ code: "email_not_verified", emailSent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(owner.email);
    expect(sent[0]?.subject).toBe("Confirma tu correo para Roamenu");
    const link = /https?:\/\/\S+#token=(\S+)/.exec(sent[0]?.text ?? "");
    expect(link?.[0]).toContain("/verify-email?lang=es#token=");

    const confirmed = await confirmVerificationRoute(request("/api/account/email-verification/confirm", { method: "POST", body: { token: decodeURIComponent(link?.[1] ?? "") } }));
    expect(confirmed.status).toBe(200);
    const created = await createRestaurantRoute(request("/api/restaurants", { method: "POST", token: owner.token, body: { name: "Casa", sourceLanguage: "es" } }));
    expect(created.status).toBe(201);
  });

  it("isn't needed for Google, Apple and mock accounts", async () => {
    for (const prefix of ["google-", "apple-", "mock-"]) expect(await isEmailVerified(`${prefix}${randomUUID()}`)).toBe(true);
    expect(await isEmailVerified(randomUUID())).toBe(false);
  });

  it("links work once, and only the newest one counts", async () => {
    const owner = await passwordUser();
    const first = await createEmailVerificationToken(owner.userId);
    const second = await createEmailVerificationToken(owner.userId);
    expect(await confirmEmailWithToken(first!.token)).toBe(false);
    expect(await confirmEmailWithToken(second!.token)).toBe(true);
    expect(await confirmEmailWithToken(second!.token)).toBe(false);
    // Nothing left to confirm.
    expect(await createEmailVerificationToken(owner.userId)).toBeNull();
  });

  it("links expire after a day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T10:00:00Z"));
    const owner = await passwordUser();
    const link = await createEmailVerificationToken(owner.userId);
    vi.setSystemTime(new Date("2026-12-06T10:00:01Z"));
    expect(await confirmEmailWithToken(link!.token)).toBe(false);
  });

  it("is also given by a password reset, whose link reached the same inbox", async () => {
    const owner = await passwordUser();
    const reset = await createPasswordResetToken(owner.email);
    expect(await resetPasswordWithToken(reset!.token, "another-long-password-456")).toBe(true);
    expect(await isEmailVerified(owner.userId)).toBe(true);
  });

  it("can be resent and checked by the signed-in account, a few times an hour", async () => {
    const owner = await passwordUser();
    await expect((await verificationStatusRoute(request("/api/account/email-verification", { token: owner.token }))).json()).resolves.toEqual({ verified: false });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      statuses.push((await settle(sendVerificationRoute(request("/api/account/email-verification", { method: "POST", token: owner.token, body: { language: "de" } })))).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent.at(-1)?.subject).toBe("Bestätige deine E-Mail-Adresse für Roamenu");
    expect((await sendVerificationRoute(request("/api/account/email-verification", { method: "POST" }))).status).toBe(401);
  });

  it("refuses unknown links", async () => {
    const response = await confirmVerificationRoute(request("/api/account/email-verification/confirm", { method: "POST", body: { token: "made-up" } }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "invalid_verification_link" });
  });
});

describe("draft versions", () => {
  it("refuse a save based on an older copy, instead of overwriting the newer one", async () => {
    const userId = googleUser();
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    const token = createMobileAuthToken({ id: userId });
    const menuResponse = await createMenuRoute(request(`/api/restaurants/${restaurant.id}/menus`, { method: "POST", token, body: { name: "Carta" } }), params({ restaurantId: restaurant.id }));
    const { menu } = (await menuResponse.json()) as { menu: { id: string } };
    const route = params({ restaurantId: restaurant.id, menuId: menu.id });
    const read = (await (await getDraftRoute(request(`/api/restaurants/${restaurant.id}/menus/${menu.id}/draft`, { token }), route)).json()) as { draftVersion: number };
    expect(read.draftVersion).toBe(1);

    const draft = (name: string) => ({ sections: [], items: [{ id: "dish-1", sectionId: null, number: null, priceMinor: 500, name, description: "", tags: [] }] });
    const save = (body: unknown) => putDraftRoute(request(`/api/restaurants/${restaurant.id}/menus/${menu.id}/draft`, { method: "PUT", token, body }), route);

    // The phone saves first...
    const phone = await save({ ...draft("Croquetas"), baseVersion: 1 });
    expect(phone.status).toBe(200);
    await expect(phone.json()).resolves.toMatchObject({ draftVersion: 2 });
    // ...so the web page's save, started from version 1, is refused.
    const web = await save({ ...draft("Tortilla"), baseVersion: 1 });
    expect(web.status).toBe(409);
    await expect(web.json()).resolves.toMatchObject({ code: "draft_changed" });
    // Older app builds send no version and still save.
    await expect((await save(draft("Patatas"))).json()).resolves.toMatchObject({ draftVersion: 3 });
  });
});

describe("the change log", () => {
  it("records who changed what, and from where", async () => {
    const userId = googleUser();
    const { token: cookie } = await createWebSession(userId);
    const created = await createRestaurantRoute(webRequest("/api/restaurants", cookie, { method: "POST", body: { name: "Casa", sourceLanguage: "es" } }));
    const { restaurant } = (await created.json()) as { restaurant: { id: string } };
    await createMenuRoute(request(`/api/restaurants/${restaurant.id}/menus`, { method: "POST", token: createMobileAuthToken({ id: userId }), body: { name: "Carta" } }), params({ restaurantId: restaurant.id }));
    const changes = await listRestaurantChanges(restaurant.id);
    expect(changes.map(({ client, action, userId: changedBy }) => ({ client, action, changedBy }))).toEqual([
      { client: "app", action: `POST /api/restaurants/${restaurant.id}/menus`, changedBy: userId },
      { client: "web", action: "POST /api/restaurants", changedBy: userId },
    ]);
  });
});

describe("API answers", () => {
  it("are never cached", async () => {
    const response = await listRestaurantsRoute(request("/api/restaurants", { token: createMobileAuthToken({ id: googleUser() }) }));
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
