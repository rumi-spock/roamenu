import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as scanMenu } from "../src/app/api/menu-scan/route";
import { POST as createShare } from "../src/app/api/menu-shares/route";
import { POST as login } from "../src/app/api/mobile-auth/password/login/route";
import { DELETE as deleteProfile, GET as getProfile } from "../src/app/api/profile/route";
import { corsJson } from "../src/lib/cors";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { reserveAiScan } from "../src/services/rate-limit";
import { saveUserProfile } from "../src/services/user-profile-store";

const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
const sharedMenu = {
  sourceLanguage: "en",
  currency: null,
  sections: ["Soups"],
  items: [{ id: "item-1", number: "1", priceMinor: 900, originalName: "Sopa", translatedName: "Soup", pronunciation: null, description: "", allergens: [], section: 0 }],
};

function signedInUser(): { userId: string; token: string } {
  const userId = `user-${randomUUID()}`;
  return { userId, token: createMobileAuthToken({ id: userId }) };
}

function scanRequest(token: string | null, bytes: Uint8Array<ArrayBuffer>): Request {
  const body = new FormData();
  body.append("menu", new File([bytes], "menu.png", { type: "image/png" }));
  body.append("language", "en");
  return new Request("http://localhost/api/menu-scan", {
    method: "POST",
    headers: { "X-Client": "mobile", "X-Forwarded-For": "203.0.113.10", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
}

function shareRequest(token: string | null, body: string): Request {
  return new Request("http://localhost/api/menu-shares", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("menu scan route", () => {
  it("requires sign-in", async () => {
    expect((await scanMenu(scanRequest(null, pngBytes))).status).toBe(401);
  });

  it("rejects unverifiable images before reserving quota", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    const { token } = signedInUser();
    expect((await scanMenu(scanRequest(token, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])))).status).toBe(400);
    // No AI provider is configured in tests, so a valid image fails with 503 rather than 429.
    expect((await scanMenu(scanRequest(token, pngBytes))).status).toBe(503);
  });

  it("refunds failed scans and stops at the daily attempt ceiling", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    const { token } = signedInUser();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) statuses.push((await scanMenu(scanRequest(token, pngBytes))).status);
    expect(statuses).toEqual([503, 503, 503, 429]);
  });

  it("can be switched off", async () => {
    vi.stubEnv("MENU_SCAN_ENABLED", "0");
    const { token } = signedInUser();
    const response = await scanMenu(scanRequest(token, pngBytes));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "scanning_disabled" });
  });

  it("pauses scanning for everyone once the global daily ceiling is reached", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_GLOBAL_REQUESTS", "1");
    const filler = await reserveAiScan(`user-${randomUUID()}`);
    expect(filler.access).toBe("allowed");
    const { token } = signedInUser();
    const response = await scanMenu(scanRequest(token, pngBytes));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "daily_capacity_reached" });
    if (filler.access === "allowed") await filler.release();
  });
});

describe("menu share route", () => {
  it("requires sign-in", async () => {
    expect((await createShare(shareRequest(null, JSON.stringify(sharedMenu)))).status).toBe(401);
  });

  it("creates a share for a signed-in user", async () => {
    const { token } = signedInUser();
    const response = await createShare(shareRequest(token, JSON.stringify(sharedMenu)));
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ shareId: expect.any(String) });
  });

  it("rejects oversized and malformed menus", async () => {
    const { token } = signedInUser();
    expect((await createShare(shareRequest(token, JSON.stringify({ ...sharedMenu, padding: "x".repeat(600 * 1024) })))).status).toBe(413);
    expect((await createShare(shareRequest(token, "not json"))).status).toBe(400);
  });
});

describe("profile route", () => {
  it("rejects the old token once the account is deleted", async () => {
    const { userId, token } = signedInUser();
    await saveUserProfile(userId, "Test User");
    const headers = { Authorization: `Bearer ${token}` };
    expect((await deleteProfile(new Request("http://localhost/api/profile", { method: "DELETE", headers }))).status).toBe(200);
    expect((await getProfile(new Request("http://localhost/api/profile", { headers }))).status).toBe(401);
  });
});

describe("password login route", () => {
  it("rate-limits repeated attempts for one email across networks", async () => {
    const email = `${randomUUID()}@example.com`;
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await login(new Request("http://localhost/api/mobile-auth/password/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": `198.51.100.${attempt}` },
        body: JSON.stringify({ email, password: "wrong-password-123" }),
      }));
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    // Each attempt runs the deliberately slow password hash, so this test needs more than the default 5 s.
  }, 30_000);
});

describe("CORS", () => {
  it("only allows configured browser origins", () => {
    const request = new Request("http://localhost/api/health", { headers: { Origin: "http://localhost:8081" } });
    expect(corsJson(request, {}).headers.get("Access-Control-Allow-Origin")).toBeNull();
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "http://localhost:8081");
    expect(corsJson(request, {}).headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:8081");
  });
});
