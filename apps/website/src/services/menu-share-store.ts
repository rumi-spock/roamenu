import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@/services/database-client";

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

const memoryStore = new Map<string, { menu: SharedMenu; createdAt: number }>();
let schemaReady: Promise<void> | null = null;

function getMenuShareTtlMs(): number {
  const configuredHours = Number(process.env.MENU_SHARE_TTL_HOURS ?? "2");
  const ttlHours = Number.isFinite(configuredHours) && configuredHours > 0 ? configuredHours : 2;
  return ttlHours * 60 * 60 * 1000;
}

function getExpiryCutoff(): Date {
  return new Date(Date.now() - getMenuShareTtlMs());
}

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
}

async function ensureSchema(databaseUrl: string): Promise<void> {
  if (!schemaReady) {
    const sql = getDatabaseClient(databaseUrl);
    schemaReady = sql`
      CREATE TABLE IF NOT EXISTS menu_shares (
        share_id TEXT PRIMARY KEY,
        menu JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.then(() => undefined).catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

function stringValue(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`Invalid ${field}.`);
  return value.trim();
}

function nullableStringValue(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return stringValue(value, field);
}

export function normaliseMenu(value: unknown): SharedMenu {
  if (typeof value === "string") {
    try {
      return normaliseMenu(JSON.parse(value) as unknown);
    } catch {
      throw new Error("Invalid menu.");
    }
  }
  if (!value || typeof value !== "object") throw new Error("Invalid menu.");
  const menu = value as Record<string, unknown>;
  if (!Array.isArray(menu.sections) || !Array.isArray(menu.items)) throw new Error("Invalid menu.");

  const items = menu.items.map((item): SharedMenuItem => {
    if (!item || typeof item !== "object") throw new Error("Invalid menu item.");
    const source = item as Record<string, unknown>;
    if (!Array.isArray(source.allergens)) throw new Error("Invalid menu item allergens.");
    return {
      id: stringValue(source.id, "menu item id"),
      number: nullableStringValue(source.number, "menu item number"),
      priceInPence: typeof source.priceInPence === "number" ? source.priceInPence : null,
      originalName: stringValue(source.originalName, "menu item name"),
      translatedName: stringValue(source.translatedName, "menu item translation"),
      pronunciation: nullableStringValue(source.pronunciation, "menu item pronunciation"),
      description: typeof source.description === "string" ? source.description : "",
      allergens: source.allergens.filter((allergen): allergen is string => typeof allergen === "string").slice(0, 30),
      section: typeof source.section === "number" ? source.section : null,
    };
  });

  if (items.length === 0 || items.length > 500) throw new Error("Invalid menu items.");
  return {
    sourceLanguage: stringValue(menu.sourceLanguage, "source language"),
    currency: nullableStringValue(menu.currency, "currency"),
    sections: menu.sections.filter((section): section is string => typeof section === "string").slice(0, 100),
    items,
  };
}

export async function createMenuShare(value: unknown): Promise<string> {
  const menu = normaliseMenu(value);
  const shareId = randomUUID();
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    await sql`DELETE FROM menu_shares WHERE created_at < ${getExpiryCutoff()}`;
    await sql`INSERT INTO menu_shares (share_id, menu) VALUES (${shareId}, ${JSON.stringify(menu)}::jsonb)`;
  } else {
    memoryStore.set(shareId, { menu, createdAt: Date.now() });
  }
  return shareId;
}

export async function getMenuShare(shareId: string): Promise<SharedMenu | null> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    const expiryCutoff = getExpiryCutoff();
    await sql`DELETE FROM menu_shares WHERE created_at < ${expiryCutoff}`;
    const rows = await sql`SELECT menu FROM menu_shares WHERE share_id = ${shareId} AND created_at >= ${expiryCutoff}` as Array<{ menu: unknown }>;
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