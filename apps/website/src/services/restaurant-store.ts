import { randomInt } from "node:crypto";
import {
  activeGuestLanguages,
  canChangeRestaurants,
  InvalidMenuError,
  InvalidRestaurantError,
  isMenuScanLanguage,
  menuScanLanguages,
  normaliseCurrency,
  normaliseGuestLanguages,
  normaliseMenuDraft,
  normaliseMenuName,
  normaliseRestaurantName,
  normaliseSourceLanguage,
  readMenuTranslations,
  restaurantLimits,
  restaurantSlug,
  type AccountAccess,
  type GuestRestaurant,
  type MenuDraft,
  type MenuScanLanguage,
  type PublishedMenu,
  type Restaurant,
  type RestaurantMenu,
} from "@roamenu/contracts";
import { getAccountAccess, startTrial } from "@/services/account-subscription";
import { getDatabaseClient, getDatabaseUrl, toJsonParameter, type DatabaseTransaction } from "@/services/database-client";

// Roamenu Biz restaurants and their menus (docs/restaurants.md). Each menu row holds its draft:
// what the owner edits, in the restaurant's own language.

export { InvalidRestaurantError };

export class RestaurantLimitError extends Error {}
export class MenuLimitError extends Error {}
/** The draft changed since the copy the save was based on (another device saved first). */
export class DraftChangedError extends Error {}
export class SubscriptionRequiredError extends Error {}
export class LanguageLimitError extends Error {
  constructor(readonly limit: number) {
    super("Too many guest languages for the plan.");
  }
}

type StoredRestaurant = Restaurant & { owners: Set<string> };
/** The published copy of a menu, as stored. */
type PublishedContent = Omit<PublishedMenu, "id" | "name">;
/** A scan whose further pages belong to the same upload. */
export type UploadSession = { id: string; pages: number; startedAt: string };
type StoredMenu = RestaurantMenu & {
  draft: MenuDraft;
  /** Counts every change to the draft (draft_version), so saves based on an older copy can be refused. */
  draftVersion: number;
  published: PublishedContent | null;
  uploadEntries: string[];
  uploadSession: UploadSession | null;
};
/** One stored translation of one entry into one language. */
export type TranslationRow = {
  entryId: string;
  language: MenuScanLanguage;
  name: string;
  description: string;
  pronunciation: string | null;
  sourceHash: string;
  origin: "ai" | "owner";
};
type MemoryState = {
  restaurants: Map<string, StoredRestaurant>;
  menus: Map<string, StoredMenu>;
  /** By menu ID, then `${entryId}|${language}`. */
  translations: Map<string, Map<string, TranslationRow>>;
};

// On globalThis because Next.js loads API routes and pages as separate module copies.
const memory: MemoryState = ((globalThis as { __roamenuRestaurants?: MemoryState }).__roamenuRestaurants ??= {
  restaurants: new Map(),
  menus: new Map(),
  translations: new Map(),
});

const emptyDraft: MenuDraft = { sections: [], items: [] };
// No 0/o, 1/l/i: IDs are printed under QR codes and sometimes typed.
const idAlphabet = "23456789abcdefghjkmnpqrstuvwxyz";

function newId(length = 10): string {
  return Array.from({ length }, () => idAlphabet[randomInt(idAlphabet.length)]).join("");
}

type RestaurantRow = {
  restaurant_id: string;
  name: string;
  slug: string;
  source_language: string;
  currency: string | null;
  guest_languages: unknown;
  created_at: Date;
};

type MenuRow = { menu_id: string; restaurant_id: string; name: string; position: number; updated_at: Date };

function readLanguages(value: unknown): MenuScanLanguage[] {
  return Array.isArray(value) ? value.filter((entry): entry is MenuScanLanguage => typeof entry === "string" && isMenuScanLanguage(entry)) : [];
}

function restaurantFromRow(row: RestaurantRow): Restaurant {
  return {
    id: row.restaurant_id,
    name: row.name,
    slug: row.slug,
    sourceLanguage: isMenuScanLanguage(row.source_language) ? row.source_language : "en",
    currency: row.currency,
    guestLanguages: readLanguages(row.guest_languages),
    createdAt: row.created_at.toISOString(),
  };
}

function menuFromRow(row: MenuRow): RestaurantMenu {
  return { id: row.menu_id, restaurantId: row.restaurant_id, name: row.name, position: row.position, updatedAt: row.updated_at.toISOString() };
}

function publicRestaurant(stored: StoredRestaurant): Restaurant {
  return {
    id: stored.id,
    name: stored.name,
    slug: stored.slug,
    sourceLanguage: stored.sourceLanguage,
    currency: stored.currency,
    guestLanguages: [...stored.guestLanguages],
    createdAt: stored.createdAt,
  };
}

function publicMenu(stored: StoredMenu): RestaurantMenu {
  return { id: stored.id, restaurantId: stored.restaurantId, name: stored.name, position: stored.position, updatedAt: stored.updatedAt };
}

function checkLanguageLimit(languages: MenuScanLanguage[], access: AccountAccess): void {
  if (languages.length > access.guestLanguageLimit) throw new LanguageLimitError(access.guestLanguageLimit);
}

function readField(body: Record<string, unknown>, field: string): unknown {
  return Object.hasOwn(body, field) ? body[field] : undefined;
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidRestaurantError("Invalid request.");
  return value as Record<string, unknown>;
}

/** The access the creation needs: an existing trial or subscription, or a trial the account can still start. */
async function accessForNewRestaurant(userId: string, transaction: DatabaseTransaction | null): Promise<AccountAccess> {
  let access = await getAccountAccess(userId, transaction);
  if (access.status === "none") {
    if (!(await startTrial(userId, transaction))) throw new SubscriptionRequiredError("A subscription is required.");
    access = await getAccountAccess(userId, transaction);
  }
  if (!canChangeRestaurants(access)) throw new SubscriptionRequiredError("A subscription is required.");
  return access;
}

/**
 * Creates a restaurant owned by `userId`, starting the account's trial when it has none. Without
 * `guestLanguages`, guests get every language the plan allows.
 */
export async function createRestaurant(userId: string, input: unknown): Promise<{ restaurant: Restaurant; access: AccountAccess }> {
  const body = asObject(input);
  const name = normaliseRestaurantName(body.name);
  const sourceLanguage = normaliseSourceLanguage(body.sourceLanguage);
  const currency = normaliseCurrency(body.currency);
  const requestedLanguages = body.guestLanguages === undefined ? null : normaliseGuestLanguages(body.guestLanguages, sourceLanguage);
  const id = newId();
  const slug = restaurantSlug(name);

  const build = (access: AccountAccess): Restaurant => {
    const guestLanguages = requestedLanguages ?? menuScanLanguages.filter((language) => language !== sourceLanguage).slice(0, access.guestLanguageLimit);
    checkLanguageLimit(guestLanguages, access);
    return { id, name, slug, sourceLanguage, currency, guestLanguages, createdAt: new Date().toISOString() };
  };

  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const owned = [...memory.restaurants.values()].filter((restaurant) => restaurant.owners.has(userId)).length;
    if (owned >= restaurantLimits.restaurantsPerAccount) throw new RestaurantLimitError("Restaurant limit reached.");
    const access = await accessForNewRestaurant(userId, null);
    const restaurant = build(access);
    memory.restaurants.set(id, { ...restaurant, owners: new Set([userId]) });
    return { restaurant: publicRestaurant(memory.restaurants.get(id) as StoredRestaurant), access };
  }

  return getDatabaseClient(databaseUrl).begin(async (transaction) => {
    // One creation at a time per account, so two quick taps can't pass the limit together.
    await transaction`SELECT pg_advisory_xact_lock(hashtext(${`restaurant-owner:${userId}`}))`;
    const [count] = await transaction`
      SELECT COUNT(*)::int AS owned FROM restaurant_members WHERE user_id = ${userId} AND role = 'owner'
    ` as Array<{ owned: number }>;
    if ((count?.owned ?? 0) >= restaurantLimits.restaurantsPerAccount) throw new RestaurantLimitError("Restaurant limit reached.");
    const access = await accessForNewRestaurant(userId, transaction);
    const restaurant = build(access);
    const [row] = await transaction`
      INSERT INTO restaurants (restaurant_id, name, slug, source_language, currency, guest_languages)
      VALUES (${id}, ${name}, ${slug}, ${sourceLanguage}, ${currency}, ${toJsonParameter(transaction, restaurant.guestLanguages)})
      RETURNING restaurant_id, name, slug, source_language, currency, guest_languages, created_at
    ` as RestaurantRow[];
    await transaction`INSERT INTO restaurant_members (restaurant_id, user_id, role) VALUES (${id}, ${userId}, 'owner')`;
    return { restaurant: restaurantFromRow(row as RestaurantRow), access };
  });
}

export async function listRestaurantsForUser(userId: string): Promise<Restaurant[]> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    return [...memory.restaurants.values()].filter((restaurant) => restaurant.owners.has(userId)).map(publicRestaurant);
  }
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT r.restaurant_id, r.name, r.slug, r.source_language, r.currency, r.guest_languages, r.created_at
    FROM restaurants r JOIN restaurant_members m ON m.restaurant_id = r.restaurant_id
    WHERE m.user_id = ${userId}
    ORDER BY r.created_at
  ` as RestaurantRow[];
  return rows.map(restaurantFromRow);
}

/** The restaurant, when `userId` is one of its members; otherwise null, as if it didn't exist. */
export async function getRestaurantForMember(userId: string, restaurantId: string): Promise<Restaurant | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const stored = memory.restaurants.get(restaurantId);
    return stored?.owners.has(userId) ? publicRestaurant(stored) : null;
  }
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT r.restaurant_id, r.name, r.slug, r.source_language, r.currency, r.guest_languages, r.created_at
    FROM restaurants r JOIN restaurant_members m ON m.restaurant_id = r.restaurant_id
    WHERE r.restaurant_id = ${restaurantId} AND m.user_id = ${userId}
  ` as RestaurantRow[];
  return rows[0] ? restaurantFromRow(rows[0]) : null;
}

/** Changes the name, currency or guest languages. The source language can't change: every translation comes from it. */
export async function updateRestaurant(restaurant: Restaurant, input: unknown, access: AccountAccess): Promise<Restaurant> {
  const body = asObject(input);
  const sourceLanguage = readField(body, "sourceLanguage");
  if (sourceLanguage !== undefined && sourceLanguage !== restaurant.sourceLanguage) {
    throw new InvalidRestaurantError("The menu language can't be changed.");
  }
  const name = readField(body, "name") === undefined ? restaurant.name : normaliseRestaurantName(body.name);
  const currency = readField(body, "currency") === undefined ? restaurant.currency : normaliseCurrency(body.currency);
  const guestLanguages = readField(body, "guestLanguages") === undefined
    ? restaurant.guestLanguages
    : normaliseGuestLanguages(body.guestLanguages, restaurant.sourceLanguage);
  if (guestLanguages !== restaurant.guestLanguages) checkLanguageLimit(guestLanguages, access);
  const updated: Restaurant = { ...restaurant, name, slug: restaurantSlug(name), currency, guestLanguages };

  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const stored = memory.restaurants.get(restaurant.id);
    if (stored) memory.restaurants.set(restaurant.id, { ...updated, owners: stored.owners });
    return updated;
  }
  const sql = getDatabaseClient(databaseUrl);
  await sql`
    UPDATE restaurants
    SET name = ${updated.name}, slug = ${updated.slug}, currency = ${updated.currency},
        guest_languages = ${toJsonParameter(sql, updated.guestLanguages)}, updated_at = NOW()
    WHERE restaurant_id = ${restaurant.id}
  `;
  return updated;
}

/** Deletes the restaurant with its menus and memberships. */
export async function deleteRestaurant(restaurantId: string): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    memory.restaurants.delete(restaurantId);
    for (const [menuId, menu] of memory.menus) {
      if (menu.restaurantId !== restaurantId) continue;
      memory.menus.delete(menuId);
      memory.translations.delete(menuId);
    }
    return;
  }
  await getDatabaseClient(databaseUrl)`DELETE FROM restaurants WHERE restaurant_id = ${restaurantId}`;
}

export async function countOwnedRestaurants(userId: string): Promise<number> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return [...memory.restaurants.values()].filter((restaurant) => restaurant.owners.has(userId)).length;
  const [row] = await getDatabaseClient(databaseUrl)`
    SELECT COUNT(*)::int AS owned FROM restaurant_members WHERE user_id = ${userId} AND role = 'owner'
  ` as Array<{ owned: number }>;
  return row?.owned ?? 0;
}

/** For account deletion, which is refused while the account owns restaurants; removes any other memberships. */
export async function deleteRestaurantMembershipsForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (!transaction) {
    for (const restaurant of memory.restaurants.values()) restaurant.owners.delete(userId);
    return;
  }
  await transaction`DELETE FROM restaurant_members WHERE user_id = ${userId}`;
}

function memoryMenus(restaurantId: string): StoredMenu[] {
  return [...memory.menus.values()].filter((menu) => menu.restaurantId === restaurantId).sort((a, b) => a.position - b.position);
}

export async function listMenus(restaurantId: string): Promise<RestaurantMenu[]> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memoryMenus(restaurantId).map(publicMenu);
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT menu_id, restaurant_id, name, position, updated_at FROM restaurant_menus
    WHERE restaurant_id = ${restaurantId} ORDER BY position, created_at
  ` as MenuRow[];
  return rows.map(menuFromRow);
}

/** Adds an empty menu after the others. */
export async function createMenu(restaurantId: string, input: unknown): Promise<RestaurantMenu> {
  const name = normaliseMenuName(asObject(input).name);
  const id = newId();
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const existing = memoryMenus(restaurantId);
    if (existing.length >= restaurantLimits.menusPerRestaurant) throw new MenuLimitError("Menu limit reached.");
    const menu: StoredMenu = { id, restaurantId, name, position: existing.length, updatedAt: new Date().toISOString(), draft: emptyDraft, draftVersion: 1, published: null, uploadEntries: [], uploadSession: null };
    memory.menus.set(id, menu);
    return publicMenu(menu);
  }
  return getDatabaseClient(databaseUrl).begin(async (transaction) => {
    // Locks the restaurant row, so two creations can't pass the limit or take the same position.
    await transaction`SELECT restaurant_id FROM restaurants WHERE restaurant_id = ${restaurantId} FOR UPDATE`;
    const [count] = await transaction`
      SELECT COUNT(*)::int AS menus FROM restaurant_menus WHERE restaurant_id = ${restaurantId}
    ` as Array<{ menus: number }>;
    const position = count?.menus ?? 0;
    if (position >= restaurantLimits.menusPerRestaurant) throw new MenuLimitError("Menu limit reached.");
    const [row] = await transaction`
      INSERT INTO restaurant_menus (menu_id, restaurant_id, name, position, draft)
      VALUES (${id}, ${restaurantId}, ${name}, ${position}, ${toJsonParameter(transaction, emptyDraft)})
      RETURNING menu_id, restaurant_id, name, position, updated_at
    ` as MenuRow[];
    return menuFromRow(row as MenuRow);
  });
}

/** Renames a menu. Returns null when it isn't one of the restaurant's. */
export async function renameMenu(restaurantId: string, menuId: string, input: unknown): Promise<RestaurantMenu | null> {
  const name = normaliseMenuName(asObject(input).name);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (!menu || menu.restaurantId !== restaurantId) return null;
    const updated = { ...menu, name, updatedAt: new Date().toISOString() };
    memory.menus.set(menuId, updated);
    return publicMenu(updated);
  }
  const rows = await getDatabaseClient(databaseUrl)`
    UPDATE restaurant_menus SET name = ${name}, updated_at = NOW()
    WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
    RETURNING menu_id, restaurant_id, name, position, updated_at
  ` as MenuRow[];
  return rows[0] ? menuFromRow(rows[0]) : null;
}

/** Sets the order of the restaurant's menus. `menuIds` must list each of them exactly once. */
export async function reorderMenus(restaurantId: string, input: unknown): Promise<RestaurantMenu[]> {
  const menuIds = asObject(input).menuIds;
  const current = await listMenus(restaurantId);
  const currentIds = new Set(current.map((menu) => menu.id));
  if (
    !Array.isArray(menuIds)
    || menuIds.length !== current.length
    || new Set(menuIds).size !== menuIds.length
    || !menuIds.every((id) => typeof id === "string" && currentIds.has(id))
  ) {
    throw new InvalidRestaurantError("The new order must list every menu once.");
  }
  const order = menuIds as string[];
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    order.forEach((id, position) => {
      const menu = memory.menus.get(id);
      if (menu) memory.menus.set(id, { ...menu, position });
    });
    return listMenus(restaurantId);
  }
  await getDatabaseClient(databaseUrl).begin(async (transaction) => {
    for (const [position, id] of order.entries()) {
      await transaction`UPDATE restaurant_menus SET position = ${position} WHERE menu_id = ${id} AND restaurant_id = ${restaurantId}`;
    }
  });
  return listMenus(restaurantId);
}

/** Deletes a menu and closes the gap in the order. Returns false when it isn't one of the restaurant's. */
export async function deleteMenu(restaurantId: string, menuId: string): Promise<boolean> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (!menu || menu.restaurantId !== restaurantId) return false;
    memory.menus.delete(menuId);
    memory.translations.delete(menuId);
    memoryMenus(restaurantId).forEach((remaining, position) => memory.menus.set(remaining.id, { ...remaining, position }));
    return true;
  }
  return getDatabaseClient(databaseUrl).begin(async (transaction) => {
    const deleted = await transaction`
      DELETE FROM restaurant_menus WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId} RETURNING menu_id
    `;
    if (deleted.length === 0) return false;
    await transaction`
      UPDATE restaurant_menus m SET position = ordered.position
      FROM (
        SELECT menu_id, (ROW_NUMBER() OVER (ORDER BY position, created_at) - 1)::int AS position
        FROM restaurant_menus WHERE restaurant_id = ${restaurantId}
      ) ordered
      WHERE m.menu_id = ordered.menu_id
    `;
    return true;
  });
}

/** A draft as the owner pages and apps see it: `draftVersion` goes back with the next save. */
export type MenuDraftResult = { menu: RestaurantMenu; draft: MenuDraft; draftVersion: number };

/** The menu and its draft, or null when it isn't one of the restaurant's. */
export async function getMenuDraft(restaurantId: string, menuId: string): Promise<MenuDraftResult | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    return menu && menu.restaurantId === restaurantId ? { menu: publicMenu(menu), draft: menu.draft, draftVersion: menu.draftVersion } : null;
  }
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT menu_id, restaurant_id, name, position, updated_at, draft, draft_version FROM restaurant_menus
    WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
  ` as Array<MenuRow & { draft: unknown; draft_version: number }>;
  const row = rows[0];
  return row ? { menu: menuFromRow(row), draft: normaliseMenuDraft(row.draft), draftVersion: row.draft_version } : null;
}

/**
 * Replaces the draft, throwing InvalidMenuError when it is unusable. Returns null when the menu isn't one
 * of the restaurant's. With `baseVersion` (the draftVersion the edit started from), throws
 * DraftChangedError when the draft has changed since, instead of overwriting someone else's changes.
 * Without it (app builds from before versions), the save always wins, as before.
 */
export async function saveMenuDraft(restaurantId: string, menuId: string, input: unknown, baseVersion: number | null = null): Promise<MenuDraftResult | null> {
  const draft = normaliseMenuDraft(input);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (!menu || menu.restaurantId !== restaurantId) return null;
    if (baseVersion !== null && baseVersion !== menu.draftVersion) throw new DraftChangedError("The menu changed on another device.");
    const updated = { ...menu, draft, draftVersion: menu.draftVersion + 1, updatedAt: new Date().toISOString() };
    memory.menus.set(menuId, updated);
    return { menu: publicMenu(updated), draft, draftVersion: updated.draftVersion };
  }
  const sql = getDatabaseClient(databaseUrl);
  // The version check is part of the UPDATE, so two saves racing from the same version can't both win.
  const rows = await sql`
    UPDATE restaurant_menus SET draft = ${toJsonParameter(sql, draft)}, draft_version = draft_version + 1, updated_at = NOW()
    WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
      AND (${baseVersion}::integer IS NULL OR draft_version = ${baseVersion}::integer)
    RETURNING menu_id, restaurant_id, name, position, updated_at, draft_version
  ` as Array<MenuRow & { draft_version: number }>;
  const row = rows[0];
  if (row) return { menu: menuFromRow(row), draft, draftVersion: row.draft_version };
  if (baseVersion !== null && (await getMenuDraft(restaurantId, menuId))) throw new DraftChangedError("The menu changed on another device.");
  return null;
}

function readPublishedContent(value: unknown): PublishedContent | null {
  if (!value || typeof value !== "object") return null;
  const stored = value as Record<string, unknown>;
  try {
    const { sections, items } = normaliseMenuDraft(stored);
    return {
      publishedAt: typeof stored.publishedAt === "string" ? stored.publishedAt : new Date(0).toISOString(),
      sections,
      items,
      translations: readMenuTranslations(stored.translations),
    };
  } catch {
    return null;
  }
}

/**
 * Publishes the draft as it is now, so guests see it. Returns null when the menu isn't one of the
 * restaurant's; throws InvalidMenuError when the draft has no dishes. `translations` are the current
 * translations (see restaurant-translations.ts).
 */
export async function publishMenu(
  restaurantId: string,
  menuId: string,
  translations: PublishedMenu["translations"] = {},
): Promise<{ menu: RestaurantMenu; publishedAt: string } | null> {
  const found = await getMenuDraft(restaurantId, menuId);
  if (!found) return null;
  if (found.draft.items.length === 0) throw new InvalidMenuError("Add at least one dish before publishing.");
  const publishedAt = new Date().toISOString();
  const content: PublishedContent = { publishedAt, sections: found.draft.sections, items: found.draft.items, translations };

  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (!menu) return null;
    memory.menus.set(menuId, { ...menu, published: content });
    return { menu: found.menu, publishedAt };
  }
  const sql = getDatabaseClient(databaseUrl);
  const rows = await sql`
    UPDATE restaurant_menus SET published = ${toJsonParameter(sql, content)}, published_at = ${new Date(publishedAt)}
    WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
    RETURNING menu_id
  `;
  return rows.length > 0 ? { menu: found.menu, publishedAt } : null;
}

/** When the publishing account's guest pages are online: during the trial or subscription, and for 30 days after. */
function isOnline(access: AccountAccess): boolean {
  return access.status === "trial" || access.status === "active" || access.status === "grace";
}

/**
 * The public page of a restaurant: its published menus, in order. Null when it doesn't exist or its
 * owner's trial or subscription ended more than 30 days ago.
 */
export async function getGuestRestaurant(restaurantId: string): Promise<GuestRestaurant | null> {
  const databaseUrl = getDatabaseUrl();
  let restaurant: Restaurant;
  let ownerId: string | undefined;
  let menus: PublishedMenu[];

  if (!databaseUrl) {
    const stored = memory.restaurants.get(restaurantId);
    if (!stored) return null;
    restaurant = publicRestaurant(stored);
    ownerId = [...stored.owners][0];
    menus = memoryMenus(restaurantId).flatMap((menu) => menu.published ? [{ id: menu.id, name: menu.name, ...menu.published }] : []);
  } else {
    const sql = getDatabaseClient(databaseUrl);
    const rows = await sql`
      SELECT r.restaurant_id, r.name, r.slug, r.source_language, r.currency, r.guest_languages, r.created_at,
        (SELECT user_id FROM restaurant_members m WHERE m.restaurant_id = r.restaurant_id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) AS owner_id
      FROM restaurants r WHERE r.restaurant_id = ${restaurantId}
    ` as Array<RestaurantRow & { owner_id: string | null }>;
    const row = rows[0];
    if (!row) return null;
    restaurant = restaurantFromRow(row);
    ownerId = row.owner_id ?? undefined;
    const menuRows = await sql`
      SELECT menu_id, name, published FROM restaurant_menus
      WHERE restaurant_id = ${restaurantId} AND published IS NOT NULL
      ORDER BY position, created_at
    ` as Array<{ menu_id: string; name: string; published: unknown }>;
    menus = menuRows.flatMap((menu) => {
      const content = readPublishedContent(menu.published);
      return content ? [{ id: menu.menu_id, name: menu.name, ...content }] : [];
    });
  }

  const access = ownerId ? await getAccountAccess(ownerId) : null;
  if (!access || !isOnline(access)) return null;
  // After a downgrade, guests see only as many languages as the plan allows.
  const guestLanguages = activeGuestLanguages(restaurant.guestLanguages, access);
  const { id, name, slug, sourceLanguage, currency } = restaurant;
  return { restaurant: { id, name, slug, sourceLanguage, currency, guestLanguages }, menus };
}

/** The scan state of a menu, or null when it isn't one of the restaurant's. */
export async function getMenuUploadState(restaurantId: string, menuId: string): Promise<{ uploadEntries: string[]; uploadSession: UploadSession | null } | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    return menu && menu.restaurantId === restaurantId ? { uploadEntries: [...menu.uploadEntries], uploadSession: menu.uploadSession } : null;
  }
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT upload_entries, upload_session FROM restaurant_menus WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
  ` as Array<{ upload_entries: unknown; upload_session: unknown }>;
  const row = rows[0];
  if (!row) return null;
  const session = row.upload_session as Partial<UploadSession> | null;
  return {
    uploadEntries: Array.isArray(row.upload_entries) ? row.upload_entries.filter((id): id is string => typeof id === "string") : [],
    uploadSession: session && typeof session.id === "string" && typeof session.pages === "number" && typeof session.startedAt === "string"
      ? { id: session.id, pages: session.pages, startedAt: session.startedAt }
      : null,
  };
}

/** Saves a draft made by a scan, with the entries the upload pays to translate and the upload in progress. */
export async function saveScannedDraft(
  restaurantId: string,
  menuId: string,
  draftInput: MenuDraft,
  uploadEntries: string[],
  uploadSession: UploadSession,
): Promise<MenuDraftResult | null> {
  const draft = normaliseMenuDraft(draftInput);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (!menu || menu.restaurantId !== restaurantId) return null;
    const updated = { ...menu, draft, draftVersion: menu.draftVersion + 1, uploadEntries, uploadSession, updatedAt: new Date().toISOString() };
    memory.menus.set(menuId, updated);
    return { menu: publicMenu(updated), draft, draftVersion: updated.draftVersion };
  }
  const sql = getDatabaseClient(databaseUrl);
  const rows = await sql`
    UPDATE restaurant_menus
    SET draft = ${toJsonParameter(sql, draft)}, upload_entries = ${toJsonParameter(sql, uploadEntries)},
        upload_session = ${toJsonParameter(sql, uploadSession)}, draft_version = draft_version + 1, updated_at = NOW()
    WHERE menu_id = ${menuId} AND restaurant_id = ${restaurantId}
    RETURNING menu_id, restaurant_id, name, position, updated_at, draft_version
  ` as Array<MenuRow & { draft_version: number }>;
  return rows[0] ? { menu: menuFromRow(rows[0]), draft, draftVersion: rows[0].draft_version } : null;
}

/** After a sync translated them, the upload's entries cost edits like any other change. */
export async function clearUploadEntries(menuId: string): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const menu = memory.menus.get(menuId);
    if (menu) memory.menus.set(menuId, { ...menu, uploadEntries: [] });
    return;
  }
  await getDatabaseClient(databaseUrl)`UPDATE restaurant_menus SET upload_entries = '[]'::jsonb WHERE menu_id = ${menuId}`;
}

/** Takes the currency a scan found when the owner hasn't set one. */
export async function setRestaurantCurrencyIfMissing(restaurantId: string, currency: string): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const stored = memory.restaurants.get(restaurantId);
    if (stored && !stored.currency) memory.restaurants.set(restaurantId, { ...stored, currency });
    return;
  }
  await getDatabaseClient(databaseUrl)`
    UPDATE restaurants SET currency = ${currency}, updated_at = NOW() WHERE restaurant_id = ${restaurantId} AND currency IS NULL
  `;
}

function translationKey(entryId: string, language: string): string {
  return `${entryId}|${language}`;
}

export async function listTranslationRows(menuId: string): Promise<TranslationRow[]> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return [...(memory.translations.get(menuId)?.values() ?? [])];
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT entry_id, language, name, description, pronunciation, source_hash, origin FROM menu_translations WHERE menu_id = ${menuId}
  ` as Array<{ entry_id: string; language: string; name: string; description: string; pronunciation: string | null; source_hash: string; origin: string }>;
  return rows.flatMap((row) => isMenuScanLanguage(row.language)
    ? [{
      entryId: row.entry_id,
      language: row.language,
      name: row.name,
      description: row.description,
      pronunciation: row.pronunciation,
      sourceHash: row.source_hash,
      origin: row.origin === "owner" ? "owner" as const : "ai" as const,
    }]
    : []);
}

/** Inserts or replaces translations. */
export async function saveTranslationRows(menuId: string, rows: TranslationRow[]): Promise<void> {
  if (rows.length === 0) return;
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const stored = memory.translations.get(menuId) ?? new Map<string, TranslationRow>();
    for (const row of rows) stored.set(translationKey(row.entryId, row.language), row);
    memory.translations.set(menuId, stored);
    return;
  }
  await getDatabaseClient(databaseUrl).begin(async (transaction) => {
    for (const row of rows) {
      await transaction`
        INSERT INTO menu_translations (menu_id, entry_id, language, name, description, pronunciation, source_hash, origin, updated_at)
        VALUES (${menuId}, ${row.entryId}, ${row.language}, ${row.name}, ${row.description}, ${row.pronunciation}, ${row.sourceHash}, ${row.origin}, NOW())
        ON CONFLICT (menu_id, entry_id, language) DO UPDATE SET
          name = EXCLUDED.name, description = EXCLUDED.description, pronunciation = EXCLUDED.pronunciation,
          source_hash = EXCLUDED.source_hash, origin = EXCLUDED.origin, updated_at = NOW()
      `;
    }
  });
}

export async function deleteTranslationRow(menuId: string, entryId: string, language: string): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    memory.translations.get(menuId)?.delete(translationKey(entryId, language));
    return;
  }
  await getDatabaseClient(databaseUrl)`
    DELETE FROM menu_translations WHERE menu_id = ${menuId} AND entry_id = ${entryId} AND language = ${language}
  `;
}

/** Removes translations of entries the draft no longer has. */
export async function deleteTranslationRowsExcept(menuId: string, entryIds: string[]): Promise<void> {
  const keep = new Set(entryIds);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const stored = memory.translations.get(menuId);
    for (const [key, row] of stored ?? []) if (!keep.has(row.entryId)) stored?.delete(key);
    return;
  }
  await getDatabaseClient(databaseUrl)`
    DELETE FROM menu_translations WHERE menu_id = ${menuId} AND NOT (entry_id = ANY(${entryIds}))
  `;
}

/** Deletes the restaurants these accounts own; returns how many. */
export async function deleteRestaurantsOwnedBy(userIds: string[]): Promise<number> {
  if (userIds.length === 0) return 0;
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const owned = [...memory.restaurants.values()].filter((restaurant) => userIds.some((userId) => restaurant.owners.has(userId)));
    for (const restaurant of owned) await deleteRestaurant(restaurant.id);
    return owned.length;
  }
  const rows = await getDatabaseClient(databaseUrl)`
    DELETE FROM restaurants WHERE restaurant_id IN (
      SELECT restaurant_id FROM restaurant_members WHERE role = 'owner' AND user_id = ANY(${userIds})
    ) RETURNING restaurant_id
  `;
  return rows.length;
}
