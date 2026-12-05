import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

// Helpers of the website's owner pages: who the server components think is signed in, which language
// they show, the shared memory stores, and translated error messages.

const request = { cookies: new Map<string, string>(), headers: new Headers() };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined) }),
  headers: async () => request.headers,
}));

const { currentOwnerUserId, ownerLanguage } = await import("../src/lib/owner-session");
const { createWebSession } = await import("../src/services/web-session");
const { sharedMemory } = await import("../src/services/memory-store");
const { errorText } = await import("../src/app/owner/owner-client");
const { bizTextFor } = await import("@roamenu/shared-utils/biz-text");

afterEach(() => {
  request.cookies.clear();
  request.headers = new Headers();
});

describe("the owner pages' sign-in check", () => {
  it("reads the plain cookie on http and the __Host- one on https, never the other", async () => {
    const userId = `google-${randomUUID()}`;
    const { token } = await createWebSession(userId);
    request.cookies.set("roamenu_session", token);
    expect(await currentOwnerUserId()).toBe(userId);
    // Over HTTPS only the __Host- cookie counts: a plain one could have been set by a sibling subdomain.
    request.headers = new Headers({ "x-forwarded-proto": "https" });
    expect(await currentOwnerUserId()).toBeNull();
    request.cookies.set("__Host-roamenu_session", token);
    expect(await currentOwnerUserId()).toBe(userId);
  });

  it("is signed out without a cookie or with an unknown one", async () => {
    expect(await currentOwnerUserId()).toBeNull();
    request.cookies.set("roamenu_session", "made-up");
    expect(await currentOwnerUserId()).toBeNull();
  });
});

describe("the owner pages' language", () => {
  it("is the one picked, else the browser's first one we have, else English", async () => {
    request.headers = new Headers({ "accept-language": "xx-XX, pt-BR;q=0.9, en;q=0.5" });
    expect(await ownerLanguage()).toBe("pt");
    request.cookies.set("roamenu_owner_language", "ar");
    expect(await ownerLanguage()).toBe("ar");
    request.cookies.set("roamenu_owner_language", "not-a-language");
    request.headers = new Headers();
    expect(await ownerLanguage()).toBe("en");
  });
});

describe("shared memory stores", () => {
  it("give every copy of a module the same store", () => {
    const name = `test-${randomUUID()}`;
    const first = sharedMemory(name, () => new Map<string, number>());
    first.set("a", 1);
    expect(sharedMemory(name, () => new Map<string, number>()).get("a")).toBe(1);
  });
});

describe("error messages", () => {
  it("are the owner's language, with numbers filled in, and a general one for unknown codes", () => {
    const text = bizTextFor("es");
    expect(errorText(text, { code: "draft_changed" })).toBe(text.error_draft_changed);
    expect(errorText(text, { code: "language_limit_reached", limit: 10 })).toContain("10");
    expect(errorText(text, { code: "something_new" })).toBe(text.error_default);
  });
});
