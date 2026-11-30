import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteUserAccount } from "../src/services/account-deletion";
import { getDatabaseClient } from "../src/services/database-client";
import { createMenuShare, getMenuShare, type SharedMenu } from "../src/services/menu-share-store";
import { authenticateMobileRequest, createMobileAuthToken } from "../src/services/mobile-auth-token";
import { authenticatePasswordAccount, createPasswordAccount, needsRehash } from "../src/services/password-auth";
import { reserveRequest } from "../src/services/rate-limit";
import { getUserProfile, saveUserProfile } from "../src/services/user-profile-store";

// Runs only against an explicitly provided disposable database, such as the Postgres service in CI.
const databaseUrl = process.env.ROAMENU_TEST_DATABASE_URL;

const sharedMenu: SharedMenu = {
  sourceLanguage: "en",
  currency: "EUR",
  sections: ["Starters"],
  items: [{ id: "item-1", number: "1", priceInPence: 750, originalName: "Sopa", translatedName: "Soup", pronunciation: null, description: "", allergens: ["celery"], section: 0 }],
};

describe.skipIf(!databaseUrl)("Postgres-backed stores", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", databaseUrl ?? "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (databaseUrl) await getDatabaseClient(databaseUrl).end();
  });

  it("upgrades an older password hash after a successful sign-in", async () => {
    const email = `${randomUUID()}@example.com`;
    const password = "correct-horse-battery";
    const account = await createPasswordAccount(email, password);
    const salt = randomBytes(16);
    const legacyHash = `scrypt$16384$8$1$${salt.toString("base64url")}$${scryptSync(password, salt, 64, { N: 16_384, r: 8, p: 1 }).toString("base64url")}`;
    const sql = getDatabaseClient(databaseUrl ?? "");
    await sql`UPDATE password_accounts SET password_hash = ${legacyHash} WHERE user_id = ${account.userId}`;

    await expect(authenticatePasswordAccount(email, "wrong-password-123")).resolves.toBeNull();
    const [unchanged] = await sql<Array<{ password_hash: string }>>`SELECT password_hash FROM password_accounts WHERE user_id = ${account.userId}`;
    expect(unchanged.password_hash).toBe(legacyHash);

    await expect(authenticatePasswordAccount(email, password)).resolves.toEqual({ userId: account.userId, email });
    const [upgraded] = await sql<Array<{ password_hash: string }>>`SELECT password_hash FROM password_accounts WHERE user_id = ${account.userId}`;
    expect(needsRehash(upgraded.password_hash)).toBe(false);
    await expect(authenticatePasswordAccount(email, password)).resolves.toEqual({ userId: account.userId, email });
  });

  it("enforces limits atomically and refunds released reservations", async () => {
    const rule = { namespace: `integration-${randomUUID()}`, limit: 2, windowMs: 60_000 };
    const identifier = "user:integration";
    const first = await reserveRequest(rule, identifier);
    const second = await reserveRequest(rule, identifier);
    const third = await reserveRequest(rule, identifier);
    expect([first.allowed, second.allowed, third.allowed]).toEqual([true, true, false]);

    await second.release();
    await second.release();
    const fourth = await reserveRequest(rule, identifier);
    const fifth = await reserveRequest(rule, identifier);
    expect([fourth.allowed, fifth.allowed]).toEqual([true, false]);
  });

  it("allows exactly the limit when reservations arrive in parallel", async () => {
    const rule = { namespace: `integration-${randomUUID()}`, limit: 3, windowMs: 60_000 };
    const reservations = await Promise.all(Array.from({ length: 10 }, () => reserveRequest(rule, "user:parallel")));
    expect(reservations.filter((reservation) => reservation.allowed)).toHaveLength(3);
  });

  it("stores and returns owner-scoped shares", async () => {
    const shareId = await createMenuShare(sharedMenu, `user-${randomUUID()}`);
    await expect(getMenuShare(shareId)).resolves.toEqual(sharedMenu);
  });

  it("deletes the account in one transaction and revokes existing tokens", async () => {
    const email = `${randomUUID()}@example.com`;
    const password = "correct horse battery staple";
    const account = await createPasswordAccount(email, password);
    await saveUserProfile(account.userId, "Integration User");
    const shareId = await createMenuShare(sharedMenu, account.userId);
    const token = createMobileAuthToken({ id: account.userId, email });
    const request = new Request("http://localhost/api/profile", { headers: { Authorization: `Bearer ${token}` } });
    await expect(authenticateMobileRequest(request)).resolves.toMatchObject({ sub: account.userId });

    await deleteUserAccount(account.userId);

    await expect(authenticatePasswordAccount(email, password)).resolves.toBeNull();
    await expect(getUserProfile(account.userId)).resolves.toBeNull();
    await expect(getMenuShare(shareId)).resolves.toBeNull();
    await expect(authenticateMobileRequest(request)).resolves.toBeNull();
  });
});
