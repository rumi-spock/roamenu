import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "../src/app/api/health/route";
import { getPendingMigrations, migrations, runMigrations } from "../src/db/migrations";
import { deleteUserAccount } from "../src/services/account-deletion";
import { applyStoreSubscription, getAccountAccess, lapsedOwners } from "../src/services/account-subscription";
import { getAccountUsage, reserveUsage } from "../src/services/account-usage";
import { importPdfMenus, scanMenuPage } from "../src/services/restaurant-scan";
import { publishedTranslations, syncTranslations } from "../src/services/restaurant-translations";
import { getDatabaseClient } from "../src/services/database-client";
import { createMenuShare, deleteExpiredMenuShares, getMenuShare, type SharedMenu } from "../src/services/menu-share-store";
import { authenticateMobileRequest, createMobileAuthToken } from "../src/services/mobile-auth-token";
import { authenticatePasswordAccount, createPasswordAccount, needsRehash } from "../src/services/password-auth";
import { createPasswordResetToken, deleteExpiredPasswordResetTokens, resetPasswordWithToken } from "../src/services/password-reset";
import { deleteStaleRateLimits, reserveRequest } from "../src/services/rate-limit";
import {
  countOwnedRestaurants,
  deleteRestaurantsOwnedBy,
  createMenu,
  createRestaurant,
  deleteMenu,
  deleteRestaurant,
  getGuestRestaurant,
  getMenuDraft,
  getRestaurantForMember,
  listMenus,
  listRestaurantsForUser,
  publishMenu,
  reorderMenus,
  RestaurantLimitError,
  saveMenuDraft,
  DraftChangedError,
  SubscriptionRequiredError,
  updateRestaurant,
} from "../src/services/restaurant-store";
import { getUserProfile, saveUserProfile } from "../src/services/user-profile-store";
import { confirmEmailWithToken, createEmailVerificationToken, deleteExpiredEmailVerificationTokens, isEmailVerified } from "../src/services/email-verification";
import { deleteOldRestaurantChanges, listRestaurantChanges, recordRestaurantChange } from "../src/services/restaurant-changes";
import { createWebSession, deleteExpiredWebSessions, deleteWebSession, getWebSession } from "../src/services/web-session";
import { POST as signOutEverywhere } from "../src/app/api/web-auth/sign-out-everywhere/route";
import { revokeUserTokens } from "../src/services/token-revocation-store";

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

  it("resets a password once, with only the newest link, and signs out old sessions", async () => {
    const email = `${randomUUID()}@example.com`;
    const account = await createPasswordAccount(email, "old-password-123");
    const request = new Request("http://localhost/api/profile", { headers: { Authorization: `Bearer ${createMobileAuthToken({ id: account.userId, email })}` } });
    const first = await createPasswordResetToken(email.toUpperCase());
    const second = await createPasswordResetToken(email);
    expect(first && second).toBeTruthy();
    await expect(createPasswordResetToken(`${randomUUID()}@example.com`)).resolves.toBeNull();

    await expect(resetPasswordWithToken(first?.token ?? "", "new-password-456")).resolves.toBe(false);
    const attempts = await Promise.all([resetPasswordWithToken(second?.token ?? "", "new-password-456"), resetPasswordWithToken(second?.token ?? "", "other-password-789")]);
    expect(attempts.filter(Boolean)).toHaveLength(1);
    await expect(authenticatePasswordAccount(email, "old-password-123")).resolves.toBeNull();
    await expect(authenticateMobileRequest(request)).resolves.toBeNull();

    const sql = getDatabaseClient(databaseUrl ?? "");
    const expired = await createPasswordResetToken(email);
    await sql`UPDATE password_reset_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = ${account.userId}`;
    await expect(resetPasswordWithToken(expired?.token ?? "", "third-password-000")).resolves.toBe(false);
    await createPasswordResetToken(email);
    await sql`UPDATE password_reset_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = ${account.userId}`;
    await expect(deleteExpiredPasswordResetTokens()).resolves.toBeGreaterThanOrEqual(1);

    await createPasswordResetToken(email);
    await deleteUserAccount(account.userId);
    const [left] = await sql<Array<{ count: number }>>`SELECT COUNT(*)::int AS count FROM password_reset_tokens WHERE user_id = ${account.userId}`;
    expect(left.count).toBe(0);
  });

  it("creates one restaurant per account with a trial, even when requests race", async () => {
    const userId = `owner-${randomUUID()}`;
    const results = await Promise.allSettled([
      createRestaurant(userId, { name: "Casa Verde", sourceLanguage: "es", currency: "EUR" }),
      createRestaurant(userId, { name: "Casa Azul", sourceLanguage: "es" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: expect.any(RestaurantLimitError) });
    await expect(countOwnedRestaurants(userId)).resolves.toBe(1);
    await expect(getAccountAccess(userId)).resolves.toMatchObject({ status: "trial", plan: "languages_all" });

    const [restaurant] = await listRestaurantsForUser(userId);
    expect(restaurant?.guestLanguages).toHaveLength(31);
    await expect(getRestaurantForMember(`someone-${randomUUID()}`, restaurant?.id ?? "")).resolves.toBeNull();
    const access = await getAccountAccess(userId);
    await expect(updateRestaurant(restaurant!, { name: "Casa Roja", guestLanguages: ["en"] }, access)).resolves.toMatchObject({ slug: "casa-roja" });
    await expect(getRestaurantForMember(userId, restaurant?.id ?? "")).resolves.toMatchObject({ name: "Casa Roja", guestLanguages: ["en"] });
  });

  it("orders menus, keeps drafts, and deletes everything with the restaurant", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "en" });
    const lunch = await createMenu(restaurant.id, { name: "Lunch" });
    const dinner = await createMenu(restaurant.id, { name: "Dinner" });
    const drinks = await createMenu(restaurant.id, { name: "Drinks" });
    await reorderMenus(restaurant.id, { menuIds: [drinks.id, dinner.id, lunch.id] });
    await expect(deleteMenu(restaurant.id, dinner.id)).resolves.toBe(true);
    expect((await listMenus(restaurant.id)).map((menu) => [menu.name, menu.position])).toEqual([["Drinks", 0], ["Lunch", 1]]);

    const draft = { sections: [{ id: "s1", name: "Mains" }], items: [{ id: "i1", sectionId: "s1", name: "Fish pie", priceMinor: 1450, tags: ["fish", "dairy"] }] };
    await saveMenuDraft(restaurant.id, lunch.id, draft);
    await expect(getMenuDraft(restaurant.id, lunch.id)).resolves.toMatchObject({ draft: { items: [{ name: "Fish pie", tags: ["fish", "dairy"] }] } });
    await expect(saveMenuDraft(`other-${randomUUID()}`, lunch.id, draft)).resolves.toBeNull();

    await deleteRestaurant(restaurant.id);
    const sql = getDatabaseClient(databaseUrl ?? "");
    const [left] = await sql`
      SELECT (SELECT COUNT(*)::int FROM restaurant_menus WHERE restaurant_id = ${restaurant.id}) AS menus,
             (SELECT COUNT(*)::int FROM restaurant_members WHERE restaurant_id = ${restaurant.id}) AS members
    ` as Array<{ menus: number; members: number }>;
    expect(left).toEqual({ menus: 0, members: 0 });
  });

  it("gives each account one trial, even after the account is deleted", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "en" });
    await deleteRestaurant(restaurant.id);
    await deleteUserAccount(userId);
    await expect(getAccountAccess(userId)).resolves.toMatchObject({ status: "none" });
    await expect(createRestaurant(userId, { name: "Casa", sourceLanguage: "en" })).rejects.toBeInstanceOf(SubscriptionRequiredError);
  });

  it("publishes a copy of the draft for guests, in menu order", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", currency: "EUR" });
    const drinks = await createMenu(restaurant.id, { name: "Bebidas" });
    const food = await createMenu(restaurant.id, { name: "Carta" });
    const draft = { sections: [], items: [{ id: "i1", sectionId: null, name: "Croquetas", priceMinor: 700, tags: ["dairy"] }] };
    await saveMenuDraft(restaurant.id, food.id, draft);
    await expect(publishMenu(restaurant.id, food.id)).resolves.toMatchObject({ publishedAt: expect.any(String) });
    await saveMenuDraft(restaurant.id, drinks.id, { sections: [], items: [{ id: "d1", sectionId: null, name: "Agua", tags: [] }] });
    await publishMenu(restaurant.id, drinks.id);
    await saveMenuDraft(restaurant.id, food.id, { ...draft, items: [{ ...draft.items[0], name: "Tortilla" }] });

    const guest = await getGuestRestaurant(restaurant.id);
    expect(guest?.menus.map((menu) => menu.name)).toEqual(["Bebidas", "Carta"]);
    expect(guest?.menus[1]).toMatchObject({ items: [{ name: "Croquetas", priceMinor: 700, tags: ["dairy"] }], translations: {} });
    await expect(getGuestRestaurant(`missing-${randomUUID()}`)).resolves.toBeNull();
  });

  it("scans, translates, edits and publishes with exact usage counts", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant, access } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", guestLanguages: ["en", "de"] });
    const menu = await createMenu(restaurant.id, { name: "Carta" });
    const scanned = await scanMenuPage({
      userId, access, restaurant, menuId: menu.id, image: { mimeType: "image/jpeg", dataBase64: "" }, uploadId: null, mode: "replace", deadline: Date.now() + 60_000,
      scanPage: async () => ({
        sourceLanguage: "Spanish", currency: "EUR", currencyEvidence: "€", sections: ["Tapas"],
        items: [{ id: "x", number: null, priceMinor: 700, originalName: "Croquetas", translatedName: "Croquetas", pronunciation: null, description: "", allergens: [], tags: ["dairy"], section: 0, bounds: null }],
      }),
    });
    expect(scanned?.usage.uploadsUsed).toBe(1);
    const translator = async (request: { targetLanguage: string; entries: Array<{ id: string; name: string }> }) =>
      Object.fromEntries(request.entries.map((entry) => [entry.id, { name: `${request.targetLanguage}:${entry.name}`, description: "", pronunciation: null }]));
    // The upload paid for the scanned heading and dish; a restaurant's only menu has no name to translate.
    await expect(syncTranslations({ userId, access, restaurant, menuId: menu.id, translator })).resolves.toMatchObject({ edits: 0, charged: null, failedLanguages: [] });

    const dish = scanned?.draft.items[0];
    await saveMenuDraft(restaurant.id, menu.id, { ...scanned!.draft, items: [{ ...dish!, name: "Croquetas de jamón" }] });
    await expect(syncTranslations({ userId, access, restaurant, menuId: menu.id, translator })).resolves.toMatchObject({ edits: 1 });
    await expect(getAccountUsage(userId, access)).resolves.toMatchObject({ uploadsUsed: 1, editsUsed: 1 });
    const translations = await publishedTranslations(restaurant, menu.id);
    expect(translations.de?.entries[dish!.id]?.name).toBe("de:Croquetas de jamón");
    expect(translations.en?.menuName).toBeNull();
  });

  it("imports a PDF as separate menus, each a draft paid for by one upload", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant, access } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", guestLanguages: ["en"] });
    const page = (section: string, name: string) => ({
      sourceLanguage: "Spanish", currency: "EUR", currencyEvidence: "€", sections: [section],
      items: [{ id: "x", number: null, priceMinor: 700, originalName: name, translatedName: name, pronunciation: null, description: "", allergens: [], tags: [], section: 0, bounds: null }],
    });
    const outcome = await importPdfMenus({
      userId, access, restaurant, pdf: new Uint8Array(), fallbackName: "carta", deadline: Date.now() + 60_000,
      readPdf: async () => [1, 2].map((number) => ({ number, text: "", image: { mimeType: "image/jpeg" as const, dataBase64: String(number) } })),
      scanPage: async ({ dataBase64 }) => (dataBase64 === "1" ? page("Tapas", "Croquetas") : page("Vinos", "Rioja")),
      groupMenus: async () => [{ name: "Comida", sections: [0] }, { name: "Bebidas", sections: [1] }],
    });
    expect(outcome.menus.map((menu) => menu.name)).toEqual(["Comida", "Bebidas"]);
    expect(outcome.usage.uploadsUsed).toBe(1);
    await expect(getMenuDraft(restaurant.id, outcome.menus[1]!.id)).resolves.toMatchObject({ draft: { items: [{ name: "Rioja", priceMinor: 700 }] } });
    // The upload paid for the scanned entries, so only the menu name costs an edit.
    const translator = async (request: { targetLanguage: string; entries: Array<{ id: string; name: string }> }) =>
      Object.fromEntries(request.entries.map((entry) => [entry.id, { name: `${request.targetLanguage}:${entry.name}`, description: "", pronunciation: null }]));
    await expect(syncTranslations({ userId, access, restaurant, menuId: outcome.menus[0]!.id, translator })).resolves.toMatchObject({ edits: 1 });
  });

  it("never lets parallel requests use more than the allowance", async () => {
    const userId = `owner-${randomUUID()}`;
    await createRestaurant(userId, { name: "Casa", sourceLanguage: "en" });
    const access = await getAccountAccess(userId);
    const results = await Promise.all(Array.from({ length: 8 }, () => reserveUsage(userId, access, "uploads", 1)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    await expect(getAccountUsage(userId, access)).resolves.toMatchObject({ uploadsUsed: 5 });
  });

  it("records store subscriptions, counts language changes, and finds lapsed owners", async () => {
    const userId = `owner-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    const now = Date.now();
    await applyStoreSubscription(userId, { plan: "languages_20", activeUntil: now + 20 * 86_400_000, periodStartedAt: now - 10 * 86_400_000, store: "app_store", storeReference: "t1" });
    const access = await getAccountAccess(userId);
    expect(access).toMatchObject({ status: "active", plan: "languages_20", periodStartsAt: new Date(now - 10 * 86_400_000).toISOString() });
    expect((await reserveUsage(userId, access, "languageChanges", 2)).allowed).toBe(true);
    expect((await reserveUsage(userId, access, "languageChanges", 1)).allowed).toBe(false);
    await expect(getAccountUsage(userId, access)).resolves.toMatchObject({ languageChangesUsed: 2, uploadsLimit: 1 });

    // The trial (30 days) outlasts the paid time here, so the account lapses 60 days after the trial ends.
    expect(await lapsedOwners(60, now + 89 * 86_400_000)).not.toContain(userId);
    expect(await lapsedOwners(60, now + 91 * 86_400_000)).toContain(userId);
    await expect(deleteRestaurantsOwnedBy([userId])).resolves.toBe(1);
    await expect(getRestaurantForMember(userId, restaurant.id)).resolves.toBeNull();
  });

  it("keeps web sessions until sign-out or revocation, and ends them with the account", async () => {
    const userId = `google-${randomUUID()}`;
    const first = await createWebSession(userId);
    const second = await createWebSession(userId);
    await expect(getWebSession(first.token)).resolves.toMatchObject({ userId });
    await deleteWebSession(first.token);
    await expect(getWebSession(first.token)).resolves.toBeNull();
    await expect(getWebSession(second.token)).resolves.toMatchObject({ userId });
    // Sessions started at or before a revocation end (the next second's start still works).
    await getDatabaseClient(databaseUrl ?? "").begin((transaction) => revokeUserTokens(userId, Math.floor(Date.now() / 1000) + 1, transaction));
    await expect(getWebSession(second.token)).resolves.toBeNull();
    await expect(deleteExpiredWebSessions()).resolves.toBeGreaterThanOrEqual(0);
    const third = await createWebSession(`google-${randomUUID()}`);
    await deleteUserAccount(userId);
    await expect(getWebSession(third.token)).resolves.not.toBeNull();
  });

  it("confirms a password account's email once, with the newest link", async () => {
    const account = await createPasswordAccount(`verify-${randomUUID()}@example.com`, "a-long-password-123");
    await expect(isEmailVerified(account.userId)).resolves.toBe(false);
    const first = await createEmailVerificationToken(account.userId);
    const second = await createEmailVerificationToken(account.userId);
    await expect(confirmEmailWithToken(first!.token)).resolves.toBe(false);
    await expect(confirmEmailWithToken(second!.token)).resolves.toBe(true);
    await expect(confirmEmailWithToken(second!.token)).resolves.toBe(false);
    await expect(isEmailVerified(account.userId)).resolves.toBe(true);
    await expect(createEmailVerificationToken(account.userId)).resolves.toBeNull();
    await expect(deleteExpiredEmailVerificationTokens()).resolves.toBeGreaterThanOrEqual(0);
    // A password reset confirms the email too.
    const other = await createPasswordAccount(`verify-${randomUUID()}@example.com`, "a-long-password-123");
    const reset = await createPasswordResetToken(other.email);
    await expect(resetPasswordWithToken(reset!.token, "another-long-password-456")).resolves.toBe(true);
    await expect(isEmailVerified(other.userId)).resolves.toBe(true);
  });

  it("refuses a draft save based on an older version, even when saves race", async () => {
    const userId = `google-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    const menu = await createMenu(restaurant.id, { name: "Carta" });
    const draft = (name: string) => ({ sections: [], items: [{ id: "dish-1", sectionId: null, number: null, priceMinor: 500, name, description: "", tags: [] }] });
    await expect(getMenuDraft(restaurant.id, menu.id)).resolves.toMatchObject({ draftVersion: 1 });
    const results = await Promise.allSettled([saveMenuDraft(restaurant.id, menu.id, draft("A"), 1), saveMenuDraft(restaurant.id, menu.id, draft("B"), 1)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected" && result.reason instanceof DraftChangedError)).toHaveLength(1);
    await expect(saveMenuDraft(restaurant.id, menu.id, draft("C"))).resolves.toMatchObject({ draftVersion: 3 });
    await expect(saveMenuDraft(restaurant.id, "missing-menu", draft("D"), 3)).resolves.toBeNull();
  });

  it("records restaurant changes and drops them with the restaurant", async () => {
    const userId = `google-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    await recordRestaurantChange({ restaurantId: restaurant.id, userId, client: "web", action: "PUT /api/restaurants/x/menus/y/draft" });
    await recordRestaurantChange({ restaurantId: restaurant.id, userId, client: "app", action: "POST /api/restaurants/x/menus" });
    await expect(listRestaurantChanges(restaurant.id)).resolves.toMatchObject([{ client: "app" }, { client: "web" }]);
    await expect(deleteOldRestaurantChanges()).resolves.toBeGreaterThanOrEqual(0);
    await deleteRestaurant(restaurant.id);
    await expect(listRestaurantChanges(restaurant.id)).resolves.toEqual([]);
  });

  it("signs out everywhere: every web session and every app token, in one transaction", async () => {
    const userId = `google-${randomUUID()}`;
    const laptop = await createWebSession(userId);
    const office = await createWebSession(userId);
    const appToken = createMobileAuthToken({ id: userId });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const response = await signOutEverywhere(new Request("http://localhost/api/web-auth/sign-out-everywhere", {
      method: "POST",
      headers: { Cookie: `roamenu_session=${laptop.token}`, "X-Roamenu-Client": "web", "Sec-Fetch-Site": "same-origin" },
    }));
    expect(response.status).toBe(200);
    await expect(getWebSession(office.token)).resolves.toBeNull();
    await expect(authenticateMobileRequest(new Request("http://localhost/", { headers: { Authorization: `Bearer ${appToken}` } }))).resolves.toBeNull();
    const rows = await getDatabaseClient(databaseUrl ?? "")`SELECT 1 FROM web_sessions WHERE user_id = ${userId}`;
    expect(rows).toHaveLength(0);
  });
});
