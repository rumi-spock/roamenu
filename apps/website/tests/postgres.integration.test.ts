import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "../src/app/api/health/route";
import { getPendingMigrations, migrations, runMigrations } from "../src/db/migrations";
import { deleteUserAccount } from "../src/services/account-deletion";
import { getDatabaseClient } from "../src/services/database-client";
import { createMenuShare, deleteExpiredMenuShares, getMenuShare, type SharedMenu } from "../src/services/menu-share-store";
import { authenticateMobileRequest, createMobileAuthToken } from "../src/services/mobile-auth-token";
import { authenticatePasswordAccount, createPasswordAccount, needsRehash } from "../src/services/password-auth";
import { deleteStaleRateLimits, reserveRequest } from "../src/services/rate-limit";
import { getUserProfile, saveUserProfile } from "../src/services/user-profile-store";

// Runs only against an explicitly provided disposable database, such as the Postgres service in CI.
const databaseUrl = process.env.ROAMENU_TEST_DATABASE_URL;

const sharedMenu: SharedMenu = {
  sourceLanguage: "en",
  currency: "EUR",
  sections: ["Starters"],
  items: [{ id: "item-1", number: "1", priceMinor: 750, originalName: "Sopa", translatedName: "Soup", pronunciation: null, description: "", allergens: ["celery"], section: 0 }],
};

describe.skipIf(!databaseUrl)("Postgres-backed stores", () => {
  beforeAll(async () => {
    await runMigrations(databaseUrl ?? "");
  });

  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", databaseUrl ?? "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (databaseUrl) await getDatabaseClient(databaseUrl).end();
  });

  it("migrates once, records each version, and reports a healthy database", async () => {
    await expect(runMigrations(databaseUrl ?? "")).resolves.toEqual([]);
    await expect(getPendingMigrations(getDatabaseClient(databaseUrl ?? ""))).resolves.toEqual([]);
    const response = await health();
    await expect(response.json()).resolves.toEqual({ ok: true, problems: [] });
  });

  it("converts JSON stored as quoted strings into real JSON", async () => {
    const sql = getDatabaseClient(databaseUrl ?? "");
    const key = `legacy-${randomUUID()}`;
    const shareId = randomUUID();
    const userId = `legacy-${randomUUID()}`;
    // The way pre-Phase 3 code wrote these columns.
    await sql`INSERT INTO scan_rate_limits (client_key, request_times) VALUES (${key}, ${JSON.stringify([1, 2])}::jsonb)`;
    await sql`INSERT INTO menu_shares (share_id, menu, owner_user_id) VALUES (${shareId}, ${JSON.stringify(sharedMenu)}::jsonb, ${userId})`;
    await sql`INSERT INTO user_profiles (user_id, display_name, food_preferences) VALUES (${userId}, 'Legacy', ${JSON.stringify([{ id: "p1", label: "nuts" }])}::jsonb)`;

    const fix = migrations.find((migration) => migration.version === "0002");
    await sql.unsafe(fix?.sql ?? "");

    const [types] = await sql<Array<{ times: string; menu: string; preferences: string }>>`
      SELECT
        (SELECT jsonb_typeof(request_times) FROM scan_rate_limits WHERE client_key = ${key}) AS times,
        (SELECT jsonb_typeof(menu) FROM menu_shares WHERE share_id = ${shareId}) AS menu,
        (SELECT jsonb_typeof(food_preferences) FROM user_profiles WHERE user_id = ${userId}) AS preferences
    `;
    expect(types).toEqual({ times: "array", menu: "object", preferences: "array" });
    await expect(getMenuShare(shareId)).resolves.toEqual(sharedMenu);
    await expect(getUserProfile(userId)).resolves.toMatchObject({ foodPreferences: [{ id: "p1", label: "nuts" }] });
  });

  it("renames priceInPence to priceMinor in stored shared menus", async () => {
    const sql = getDatabaseClient(databaseUrl ?? "");
    const shareId = randomUUID();
    const legacyItems = sharedMenu.items.map(({ priceMinor, ...item }) => ({ ...item, priceInPence: priceMinor }));
    await sql`INSERT INTO menu_shares (share_id, menu, owner_user_id) VALUES (${shareId}, ${sql.json({ ...sharedMenu, items: legacyItems })}, 'legacy-owner')`;

    const rename = migrations.find((migration) => migration.version === "0004");
    await sql.unsafe(rename?.sql ?? "");

    const [row] = await sql<Array<{ item: Record<string, unknown> }>>`SELECT menu -> 'items' -> 0 AS item FROM menu_shares WHERE share_id = ${shareId}`;
    expect(row.item).toMatchObject({ priceMinor: 750, originalName: "Sopa" });
    expect(row.item).not.toHaveProperty("priceInPence");
    await expect(getMenuShare(shareId)).resolves.toEqual(sharedMenu);
  });

  it("writes JSON columns as real JSON", async () => {
    const sql = getDatabaseClient(databaseUrl ?? "");
    const userId = `user-${randomUUID()}`;
    const shareId = await createMenuShare(sharedMenu, userId);
    await saveUserProfile(userId, "Json User", [{ id: "p1", label: "dairy" }]);
    const namespace = `json-${randomUUID()}`;
    await reserveRequest({ namespace, limit: 5, windowMs: 60_000 }, "user:json");
    const [types] = await sql<Array<{ menu: string; preferences: string; times: string[] }>>`
      SELECT
        (SELECT jsonb_typeof(menu) FROM menu_shares WHERE share_id = ${shareId}) AS menu,
        (SELECT jsonb_typeof(food_preferences) FROM user_profiles WHERE user_id = ${userId}) AS preferences,
        ARRAY(SELECT DISTINCT jsonb_typeof(request_times) FROM scan_rate_limits) AS times
    `;
    expect(types).toEqual({ menu: "object", preferences: "array", times: ["array"] });
  });

  it("cleans up expired shares and stale rate-limit records", async () => {
    const sql = getDatabaseClient(databaseUrl ?? "");
    const oldShare = randomUUID();
    const oldKey = `stale-${randomUUID()}`;
    await sql`INSERT INTO menu_shares (share_id, menu, owner_user_id, created_at) VALUES (${oldShare}, ${sql.json(sharedMenu)}, 'old-user', NOW() - INTERVAL '30 days')`;
    await sql`INSERT INTO scan_rate_limits (client_key, request_times, updated_at) VALUES (${oldKey}, '[]'::jsonb, NOW() - INTERVAL '3 days')`;
    const freshShare = await createMenuShare(sharedMenu, `user-${randomUUID()}`);

    expect(await deleteExpiredMenuShares()).toBeGreaterThanOrEqual(1);
    expect(await deleteStaleRateLimits()).toBeGreaterThanOrEqual(1);

    const remaining = await sql`SELECT share_id FROM menu_shares WHERE share_id IN (${oldShare}, ${freshShare})`;
    expect(remaining.map((row) => row.share_id)).toEqual([freshShare]);
    expect(await sql`SELECT 1 FROM scan_rate_limits WHERE client_key = ${oldKey}`).toHaveLength(0);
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
