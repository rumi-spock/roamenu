import { randomUUID } from "node:crypto";
import { InvalidMenuError, normaliseSharedMenu, type SharedMenu, type SharedMenuItem } from "@roamenu/contracts";
import { getDatabaseClient, getDatabaseUrl, toJsonParameter, type DatabaseTransaction } from "@/services/database-client";

// Shared menus are validated by the contracts package, which the apps use too.
export { InvalidMenuError, type SharedMenu, type SharedMenuItem };
export const normaliseMenu = normaliseSharedMenu;

const defaultShareTtlHours = 168;
type StoredShare = { menu: SharedMenu; createdAt: number; ownerUserId: string };
// Without a database, shares live in memory. The map hangs off globalThis because Next.js loads
// API routes and pages as separate module copies; a module-level map would differ between them.
const memoryStore: Map<string, StoredShare> = ((globalThis as { __roamenuMenuShares?: Map<string, StoredShare> }).__roamenuMenuShares ??= new Map());

function getMenuShareTtlMs(): number {
  const configuredHours = Number(process.env.MENU_SHARE_TTL_HOURS ?? defaultShareTtlHours);
  const ttlHours = Number.isFinite(configuredHours) && configuredHours > 0 ? configuredHours : defaultShareTtlHours;
  return ttlHours * 60 * 60 * 1000;
}

function getExpiryCutoff(): Date {
  return new Date(Date.now() - getMenuShareTtlMs());
}

export async function createMenuShare(value: unknown, ownerUserId: string): Promise<string> {
  const menu = normaliseMenu(value);
  const shareId = randomUUID();
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    // Expired shares are removed by the daily clean-up (/api/cron/cleanup).
    const sql = getDatabaseClient(databaseUrl);
    await sql`INSERT INTO menu_shares (share_id, menu, owner_user_id) VALUES (${shareId}, ${toJsonParameter(sql, menu)}, ${ownerUserId})`;
  } else {
    memoryStore.set(shareId, { menu, createdAt: Date.now(), ownerUserId });
  }
  return shareId;
}

export async function getMenuShare(shareId: string): Promise<SharedMenu | null> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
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
/** Deletes shares past their lifetime and returns how many were removed. */
export async function deleteExpiredMenuShares(): Promise<number> {
  const databaseUrl = getDatabaseUrl();
  const cutoff = getExpiryCutoff();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM menu_shares WHERE created_at < ${cutoff} RETURNING share_id`;
    return rows.length;
  }
  let removed = 0;
  for (const [shareId, stored] of memoryStore) {
    if (stored.createdAt < cutoff.getTime()) {
      memoryStore.delete(shareId);
      removed += 1;
    }
  }
  return removed;
}
