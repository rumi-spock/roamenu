import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { logError } from "@/lib/observability";
import type { RequestClient } from "@/lib/request-auth";

// A short record of every change to a restaurant: who, from the app or the website, what (the request's
// method and path, which hold only IDs), and when. It lets a misused account be spotted and investigated.

export type RestaurantChange = { restaurantId: string; userId: string; client: RequestClient; action: string; createdAt: string };

/** How long changes are kept. */
export const restaurantChangeRetentionDays = 180;
const maximumActionLength = 200;
const memoryChanges: RestaurantChange[] = [];

/** Records a change. Never throws: a failed record is logged and the change goes ahead. */
export async function recordRestaurantChange(change: Omit<RestaurantChange, "createdAt">): Promise<void> {
  const action = change.action.slice(0, maximumActionLength);
  try {
    const databaseUrl = getDatabaseUrl();
    if (databaseUrl) {
      await getDatabaseClient(databaseUrl)`
        INSERT INTO restaurant_changes (restaurant_id, user_id, client, action)
        VALUES (${change.restaurantId}, ${change.userId}, ${change.client}, ${action})
      `;
      return;
    }
    memoryChanges.push({ ...change, action, createdAt: new Date().toISOString() });
    if (memoryChanges.length > 1000) memoryChanges.shift();
  } catch (error: unknown) {
    logError("restaurant_change_record_failed", error, { restaurantId: change.restaurantId });
  }
}

/** The restaurant's latest changes, newest first. */
export async function listRestaurantChanges(restaurantId: string, limit = 50): Promise<RestaurantChange[]> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memoryChanges.filter((change) => change.restaurantId === restaurantId).reverse().slice(0, limit);
  const rows = await getDatabaseClient(databaseUrl)<Array<{ restaurant_id: string; user_id: string; client: RequestClient; action: string; created_at: Date }>>`
    SELECT restaurant_id, user_id, client, action, created_at FROM restaurant_changes
    WHERE restaurant_id = ${restaurantId} ORDER BY created_at DESC, change_id DESC LIMIT ${limit}
  `;
  return rows.map((row) => ({ restaurantId: row.restaurant_id, userId: row.user_id, client: row.client, action: row.action, createdAt: row.created_at.toISOString() }));
}

/** Removes changes older than the retention period (daily clean-up). Returns how many were removed. */
export async function deleteOldRestaurantChanges(): Promise<number> {
  const cutoff = new Date(Date.now() - restaurantChangeRetentionDays * 24 * 60 * 60 * 1000);
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM restaurant_changes WHERE created_at < ${cutoff} RETURNING change_id`;
    return rows.length;
  }
  const before = memoryChanges.length;
  for (let index = memoryChanges.length - 1; index >= 0; index -= 1) {
    if (new Date(memoryChanges[index]!.createdAt) < cutoff) memoryChanges.splice(index, 1);
  }
  return before - memoryChanges.length;
}
