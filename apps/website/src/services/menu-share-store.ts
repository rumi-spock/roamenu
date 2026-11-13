import { randomUUID } from "node:crypto";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";

export type SharedMenuItem = {
  id: string;
  number: string | null;
  priceInPence: number | null;
  originalName: string;
  translatedName: string;
  pronunciation: string | null;
  description: string;
  allergens: string[];
  section: number | null;
};

export type SharedMenu = {
  sourceLanguage: string;
  currency: string | null;
  sections: string[];
  items: SharedMenuItem[];
};

export class InvalidMenuError extends Error {}

const defaultShareTtlHours = 168;
const limits = {
  items: 500, id: 120, number: 32, name: 300, pronunciation: 300, description: 2_000,
  allergens: 30, allergen: 80, sections: 100, section: 120, sourceLanguage: 40, currency: 16,
} as const;

const memoryStore = new Map<string, { menu: SharedMenu; createdAt: number; ownerUserId: string }>();
let schemaReady: Promise<void> | null = null;

function getMenuShareTtlMs(): number {
  const configuredHours = Number(process.env.MENU_SHARE_TTL_HOURS ?? defaultShareTtlHours);
  const ttlHours = Number.isFinite(configuredHours) && configuredHours > 0 ? configuredHours : defaultShareTtlHours;
  return ttlHours * 60 * 60 * 1000;
}

function getExpiryCutoff(): Date {
  return new Date(Date.now() - getMenuShareTtlMs());
}

export async function ensureMenuShareSchema(databaseUrl: string): Promise<void> {
  if (!schemaReady) {
    const sql = getDatabaseClient(databaseUrl);
    schemaReady = sql`
      CREATE TABLE IF NOT EXISTS menu_shares (
        share_id TEXT PRIMARY KEY,
        menu JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.then(async () => {
      await sql`ALTER TABLE menu_shares ADD COLUMN IF NOT EXISTS owner_user_id TEXT`;
    }).catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

// Slices by code point so emoji and other astral characters are never split.
function truncate(value: string, maximumLength: number): string {
  return Array.from(value.replaceAll("\u0000", "")).slice(0, maximumLength).join("");
}

function stringValue(value: unknown, field: string, maximumLength: number): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new InvalidMenuError(`Invalid ${field}.`);
  return truncate(value.trim(), maximumLength);
}

function nullableStringValue(value: unknown, field: string, maximumLength: number): string | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim().length === 0)) return null;
  return stringValue(value, field, maximumLength);
}

export function normaliseMenu(value: unknown): SharedMenu {
  if (typeof value === "string") {
    try {
      return normaliseMenu(JSON.parse(value) as unknown);
    } catch {
      throw new InvalidMenuError("Invalid menu.");
    }
  }
  if (!value || typeof value !== "object") throw new InvalidMenuError("Invalid menu.");
  const menu = value as Record<string, unknown>;
  if (!Array.isArray(menu.sections) || !Array.isArray(menu.items)) throw new InvalidMenuError("Invalid menu.");
  if (menu.items.length === 0 || menu.items.length > limits.items) throw new InvalidMenuError("Invalid menu items.");

  const items = menu.items.map((item): SharedMenuItem => {
    if (!item || typeof item !== "object") throw new InvalidMenuError("Invalid menu item.");
    const source = item as Record<string, unknown>;
    if (!Array.isArray(source.allergens)) throw new InvalidMenuError("Invalid menu item allergens.");
    return {
      id: stringValue(source.id, "menu item id", limits.id),
      number: nullableStringValue(source.number, "menu item number", limits.number),
      priceInPence: typeof source.priceInPence === "number" && Number.isSafeInteger(source.priceInPence) && source.priceInPence >= 0 ? source.priceInPence : null,
      originalName: stringValue(source.originalName, "menu item name", limits.name),
      translatedName: stringValue(source.translatedName, "menu item translation", limits.name),
      pronunciation: nullableStringValue(source.pronunciation, "menu item pronunciation", limits.pronunciation),
      description: typeof source.description === "string" ? truncate(source.description, limits.description) : "",
      allergens: source.allergens
        .filter((allergen): allergen is string => typeof allergen === "string")
        .slice(0, limits.allergens)
        .map((allergen) => truncate(allergen, limits.allergen)),
      section: typeof source.section === "number" && Number.isInteger(source.section) && source.section >= 0 ? source.section : null,
    };
  });

  return {
    sourceLanguage: stringValue(menu.sourceLanguage, "source language", limits.sourceLanguage),
    currency: nullableStringValue(menu.currency, "currency", limits.currency),
    sections: menu.sections
      .filter((section): section is string => typeof section === "string")
      .slice(0, limits.sections)
      .map((section) => truncate(section.trim(), limits.section)),
    items,
  };
}

export async function createMenuShare(value: unknown, ownerUserId: string): Promise<string> {
  const menu = normaliseMenu(value);
  const shareId = randomUUID();
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureMenuShareSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    await sql`DELETE FROM menu_shares WHERE created_at < ${getExpiryCutoff()}`;
    await sql`INSERT INTO menu_shares (share_id, menu, owner_user_id) VALUES (${shareId}, ${JSON.stringify(menu)}::jsonb, ${ownerUserId})`;
  } else {
    memoryStore.set(shareId, { menu, createdAt: Date.now(), ownerUserId });
  }
  return shareId;
}

export async function getMenuShare(shareId: string): Promise<SharedMenu | null> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureMenuShareSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    const rows = await sql`SELECT menu FROM menu_shares WHERE share_id = ${shareId} AND created_at >= ${getExpiryCutoff()}` as Array<{ menu: unknown }>;
    return rows[0] ? normaliseMenu(rows[0].menu) : null;
  }
  const stored = memoryStore.get(shareId);
  if (!stored) return null;
  const expiryCutoff = Date.now() - getMenuShareTtlMs();
  if (stored.createdAt < expiryCutoff) {
    memoryStore.delete(shareId);
    return null;
  }
  return stored.menu;
}

export async function deleteMenuSharesForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (transaction) {
    await transaction`DELETE FROM menu_shares WHERE owner_user_id = ${userId}`;
    return;
  }
  for (const [shareId, stored] of memoryStore) {
    if (stored.ownerUserId === userId) memoryStore.delete(shareId);
  }
}