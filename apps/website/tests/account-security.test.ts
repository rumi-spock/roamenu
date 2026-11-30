import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteUserAccount } from "../src/services/account-deletion";
import { getDatabaseUrl } from "../src/services/database-client";
import { createMenuShare, getMenuShare, type SharedMenu } from "../src/services/menu-share-store";
import { authenticateMobileRequest, createMobileAuthToken, isAuthSecretConfigured } from "../src/services/mobile-auth-token";
import { authenticatePasswordAccount, createPasswordAccount } from "../src/services/password-auth";
import { getUserProfile, saveUserProfile } from "../src/services/user-profile-store";

const sharedMenu: SharedMenu = {
  sourceLanguage: "en",
  currency: "GBP",
  sections: [],
  items: [{ id: "item-1", number: null, priceInPence: 900, originalName: "Soup", translatedName: "Soup", pronunciation: null, description: "", allergens: [], section: null }],
};

function requestWithToken(token: string): Request {
  return new Request("http://localhost/api/profile", { headers: { Authorization: `Bearer ${token}` } });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("mobile tokens", () => {
  it("authenticates a valid token and rejects a tampered one", async () => {
    const token = createMobileAuthToken({ id: "user-a", email: "a@example.com" });
    await expect(authenticateMobileRequest(requestWithToken(token))).resolves.toMatchObject({ sub: "user-a" });
    await expect(authenticateMobileRequest(requestWithToken(`${token}x`))).resolves.toBeNull();
  });

  it("requires an explicit user ID", () => {
    expect(() => createMobileAuthToken({ id: "" })).toThrow();
  });

  it("rejects placeholder secrets in production", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "replace-with-a-long-random-secret");
    expect(isAuthSecretConfigured()).toBe(false);
    expect(() => createMobileAuthToken({ id: "user-a" })).toThrow("AUTH_SECRET");
  });

  it("requires a database in production", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => getDatabaseUrl()).toThrow("DATABASE_URL");
  });
});

describe("account deletion", () => {
  it("removes credentials, profile and shares, and revokes existing tokens", async () => {
    const email = `${randomUUID()}@example.com`;
    const password = "correct horse battery staple";
    const account = await createPasswordAccount(email, password);
    await saveUserProfile(account.userId, "Test User");
    const shareId = await createMenuShare(sharedMenu, account.userId);
    const token = createMobileAuthToken({ id: account.userId, email });

    await deleteUserAccount(account.userId);

    await expect(authenticatePasswordAccount(email, password)).resolves.toBeNull();
    await expect(getUserProfile(account.userId)).resolves.toBeNull();
    await expect(getMenuShare(shareId)).resolves.toBeNull();
    await expect(authenticateMobileRequest(requestWithToken(token))).resolves.toBeNull();
  });

  it("accepts tokens issued after the account was deleted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await deleteUserAccount("google-returning-user");
    vi.setSystemTime(new Date("2026-01-01T00:00:05Z"));
    const token = createMobileAuthToken({ id: "google-returning-user" });
    await expect(authenticateMobileRequest(requestWithToken(token))).resolves.toMatchObject({ sub: "google-returning-user" });
  });
});
