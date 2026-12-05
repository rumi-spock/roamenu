import { NextRequest } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { POST as scanMenu } from "../src/app/api/menu-scan/route";
import { GET as getShare } from "../src/app/api/menu-shares/[shareId]/route";
import { POST as appleLogin } from "../src/app/api/mobile-auth/apple/route";
import { POST as login } from "../src/app/api/mobile-auth/password/login/route";
import { POST as register } from "../src/app/api/mobile-auth/password/register/route";
import { PUT as saveProfile } from "../src/app/api/profile/route";
import { apiErrorCodes } from "../src/lib/api-error";
import { logDebug } from "../src/lib/observability";
import { appleAudiences, defaultAppleAudiences } from "../src/services/apple-audience";
import { appleNonceMatches } from "../src/services/apple-nonce";
import { createGeminiMenuScanner } from "../src/services/menu-scanner";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { authenticatePasswordAccount, hashPassword, needsRehash } from "../src/services/password-auth";

const password = "correct-horse-battery";
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}, method = "POST"): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Forwarded-For": `192.0.2.${Math.floor(Math.random() * 250)}`, ...headers },
    body: JSON.stringify(body),
  });
}

async function expectApiError(response: Response, status: number, code: string): Promise<Record<string, unknown>> {
  expect(response.status).toBe(status);
  const body = await response.json() as Record<string, unknown>;
  expect(body).toMatchObject({ code, error: expect.any(String) });
  expect(apiErrorCodes).toContain(body.code);
  return body;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API error format", () => {
  it("returns a code with every error", async () => {
    await expectApiError(await getShare(new Request("http://localhost/api/menu-shares/missing"), { params: Promise.resolve({ shareId: "missing" }) }), 404, "not_found");
    await expectApiError(await register(jsonRequest("/api/mobile-auth/password/register", { email: "not-an-email", password, displayName: "Test" })), 400, "invalid_email");
    await expectApiError(await register(jsonRequest("/api/mobile-auth/password/register", { email: `${randomUUID()}@example.com`, password: "short", displayName: "Test" })), 400, "invalid_password");
    await expectApiError(await login(jsonRequest("/api/mobile-auth/password/login", { email: `${randomUUID()}@example.com`, password })), 401, "invalid_credentials");
  });

  it("returns only the safe validation message for an invalid profile", async () => {
    const token = createMobileAuthToken({ id: `user-${randomUUID()}` });
    const body = await expectApiError(await saveProfile(jsonRequest("/api/profile", { displayName: "x" }, { Authorization: `Bearer ${token}` }, "PUT")), 400, "invalid_display_name");
    expect(body.error).toBe("Display name must be at least 2 characters.");
  });

  it("reports the daily scan limit with its number", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_ENABLED", "1");
    vi.stubEnv("OPENAI_ENABLED", "0");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ sourceLanguage: "en", currency: null, currencyEvidence: null, sections: [], items: [] }) }] } }] })));
    const token = createMobileAuthToken({ id: `user-${randomUUID()}` });
    const scan = () => {
      const body = new FormData();
      body.append("menu", new File([pngBytes], "menu.png", { type: "image/png" }));
      return scanMenu(new Request("http://localhost/api/menu-scan", { method: "POST", headers: { "X-Client": "mobile", Authorization: `Bearer ${token}` }, body }));
    };
    expect((await scan()).status).toBe(200);
    const body = await expectApiError(await scan(), 429, "scan_limit_reached");
    expect(body).toMatchObject({ limit: 1, error: "You have reached your daily scan limit of 1. Try again tomorrow." });
  });

  it("reports an existing account by code", async () => {
    const email = `${randomUUID()}@example.com`;
    expect((await register(jsonRequest("/api/mobile-auth/password/register", { email, password, displayName: "Test" }))).status).toBe(201);
    await expectApiError(await register(jsonRequest("/api/mobile-auth/password/register", { email, password, displayName: "Test" })), 409, "account_exists");
  });
});

describe("password sign-in responses", () => {
  it("return the login token as both token and accessToken", async () => {
    const email = `${randomUUID()}@example.com`;
    const registered = await (await register(jsonRequest("/api/mobile-auth/password/register", { email, password, displayName: "Test" }))).json() as Record<string, unknown>;
    expect(registered.token).toEqual(expect.any(String));
    expect(registered.accessToken).toBe(registered.token);
    const signedIn = await (await login(jsonRequest("/api/mobile-auth/password/login", { email, password }))).json() as Record<string, unknown>;
    expect(signedIn.token).toEqual(expect.any(String));
    expect(signedIn.accessToken).toBe(signedIn.token);
  });
});

describe("password hashing", () => {
  it("uses OWASP scrypt parameters for new hashes", async () => {
    const hash = await hashPassword(password);
    expect(hash.startsWith("scrypt$16384$8$5$")).toBe(true);
    expect(needsRehash(hash)).toBe(false);
    expect(needsRehash("scrypt$16384$8$1$salt$key")).toBe(true);
  });

  // Upgrading older hashes on sign-in is covered by tests/postgres.integration.test.ts.

  it("still runs a hash check for unknown emails", async () => {
    const started = performance.now();
    await expect(authenticatePasswordAccount(`${randomUUID()}@example.com`, password)).resolves.toBeNull();
    // A real scrypt run takes tens of milliseconds; returning immediately would reveal the account doesn't exist.
    expect(performance.now() - started).toBeGreaterThan(5);
  });
});

describe("Apple sign-in audiences", () => {
  it("accept both apps by default, or the IDs set in APPLE_CLIENT_ID", () => {
    expect(appleAudiences(undefined)).toEqual(defaultAppleAudiences);
    expect(appleAudiences(" ")).toEqual(["com.roamenu.app", "com.roamenu.biz"]);
    expect(appleAudiences("com.roamenu.app")).toEqual(["com.roamenu.app"]);
    expect(appleAudiences("com.roamenu.app, com.roamenu.biz,")).toEqual(["com.roamenu.app", "com.roamenu.biz"]);
  });
});

describe("Apple sign-in nonce", () => {
  it("matches only the SHA-256 of the raw nonce", () => {
    const rawNonce = randomUUID();
    const hashed = createHash("sha256").update(rawNonce).digest("hex");
    expect(appleNonceMatches(rawNonce, hashed)).toBe(true);
    expect(appleNonceMatches(rawNonce, hashed.toUpperCase())).toBe(true);
    expect(appleNonceMatches(hashed, hashed)).toBe(false);
    expect(appleNonceMatches(rawNonce, undefined)).toBe(false);
  });

  it("is required by the route", async () => {
    await expectApiError(await appleLogin(jsonRequest("/api/mobile-auth/apple", { identityToken: "token" })), 400, "invalid_request");
  });
});

describe("small fixes", () => {
  it("sends the Gemini key in a header, not the URL", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ sourceLanguage: "en", currency: null, currencyEvidence: null, sections: [], items: [] }) }] } }] }));
    vi.stubGlobal("fetch", fetchMock);
    await createGeminiMenuScanner("secret-key").scan({ mimeType: "image/png", dataBase64: "", language: "en" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain("secret-key");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
  });

  it("ignores ROAMENU_DEBUG in production", () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.stubEnv("ROAMENU_DEBUG", "1");
    logDebug("development_event");
    expect(debug).toHaveBeenCalledTimes(1);
    vi.stubEnv("VERCEL_ENV", "production");
    logDebug("production_event");
    expect(debug).toHaveBeenCalledTimes(1);
  });

  it("sends security headers on every page", async () => {
    const rules = await nextConfig.headers!();
    const headers = Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]));
    expect(rules[0].source).toBe("/:path*");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Strict-Transport-Security"]).toMatch(/^max-age=\d{8,}; includeSubDomains$/);
  });

  it("enforces a Content Security Policy with a fresh nonce on every page", async () => {
    const { proxy, config } = await import("../src/proxy");
    const policy = (path: string) => proxy(new NextRequest(`http://localhost${path}`)).headers.get("Content-Security-Policy") ?? "";
    const first = policy("/owner");
    const second = policy("/owner");
    const nonce = /'nonce-([^']+)'/.exec(first)?.[1];
    expect(nonce).toBeTruthy();
    expect(second).not.toContain(nonce);
    expect(first).toContain("'strict-dynamic'");
    expect(first).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(first).toContain("frame-ancestors 'none'");
    expect(first).toContain("object-src 'none'");
    // Pages only: API routes answer JSON.
    expect(config.matcher[0]?.source).toMatch(/^\/\(\(\?!api\|/);
  });
});
