import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";

const memoryRevocations = new Map<string, number>();
let schemaReady: Promise<void> | null = null;

export async function ensureTokenRevocationSchema(databaseUrl: string): Promise<void> {
  if (!schemaReady) {
    const sql = getDatabaseClient(databaseUrl);
    schemaReady = sql`
      CREATE TABLE IF NOT EXISTS revoked_user_tokens (
        user_id TEXT PRIMARY KEY,
        revoked_after BIGINT NOT NULL
      )
    `.then(() => undefined).catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

export async function getTokensRevokedAfter(userId: string): Promise<number | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memoryRevocations.get(userId) ?? null;
  await ensureTokenRevocationSchema(databaseUrl);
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
