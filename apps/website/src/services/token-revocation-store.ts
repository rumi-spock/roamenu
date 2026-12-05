import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";
import { sharedMemory } from "@/services/memory-store";

const memoryRevocations = sharedMemory("token-revocations", () => new Map<string, number>());

export async function getTokensRevokedAfter(userId: string): Promise<number | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memoryRevocations.get(userId) ?? null;
  const sql = getDatabaseClient(databaseUrl);
  const rows = await sql`SELECT revoked_after FROM revoked_user_tokens WHERE user_id = ${userId}` as Array<{ revoked_after: string | number }>;
  return rows[0] ? Number(rows[0].revoked_after) : null;
}

export async function revokeUserTokens(userId: string, revokedAfterSeconds: number, transaction: DatabaseTransaction | null): Promise<void> {
  if (!transaction) {
    memoryRevocations.set(userId, revokedAfterSeconds);
    return;
  }
  await transaction`
    INSERT INTO revoked_user_tokens (user_id, revoked_after)
    VALUES (${userId}, ${revokedAfterSeconds})
    ON CONFLICT (user_id) DO UPDATE SET revoked_after = EXCLUDED.revoked_after
  `;
}

/**
 * Deletes revocations older than the longest token lifetime: every token they block has expired anyway.
 * Returns how many were removed.
 */
export async function deleteExpiredTokenRevocations(tokenLifetimeSeconds: number): Promise<number> {
  const cutoff = Math.floor(Date.now() / 1000) - tokenLifetimeSeconds;
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM revoked_user_tokens WHERE revoked_after < ${cutoff} RETURNING user_id`;
    return rows.length;
  }
  let removed = 0;
  for (const [userId, revokedAfter] of memoryRevocations) {
    if (revokedAfter < cutoff) {
      memoryRevocations.delete(userId);
      removed += 1;
    }
  }
  return removed;
}
