import { createHash, randomBytes } from "node:crypto";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";
import { getTokensRevokedAfter } from "@/services/token-revocation-store";
import { sharedMemory } from "@/services/memory-store";

// Sign-ins for the website's owner pages. The browser keeps a random token in an HttpOnly cookie
// (lib/web-session-cookie.ts); only its SHA-256 is stored here. A session ends after a quiet spell,
// after a fixed lifetime however busy it is, on sign-out, and whenever the account's tokens are
// revoked (password reset, "sign out everywhere", account deletion), exactly like the apps' tokens.

/** A session not used for this long ends. */
export const webSessionIdleSeconds = 12 * 60 * 60;
/** No session lasts longer than this, however often it is used. */
export const webSessionLifetimeSeconds = 7 * 24 * 60 * 60;
/** last_seen_at is written at most this often, so reading pages doesn't write to the database each time. */
const touchIntervalSeconds = 5 * 60;

export type WebSession = { userId: string; createdAt: number };

type MemorySession = { userId: string; createdAt: number; lastSeenAt: number; expiresAt: number };
const memorySessions = sharedMemory("web-sessions", () => new Map<string, MemorySession>());

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** Starts a session and returns the token for the cookie, which is never stored. */
export async function createWebSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const now = nowSeconds();
  const expiresAt = new Date((now + webSessionLifetimeSeconds) * 1000);
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`
      INSERT INTO web_sessions (token_hash, user_id, created_at, last_seen_at, expires_at)
      VALUES (${tokenHash}, ${userId}, ${new Date(now * 1000)}, ${new Date(now * 1000)}, ${expiresAt})
    `;
  } else {
    memorySessions.set(tokenHash, { userId, createdAt: now, lastSeenAt: now, expiresAt: now + webSessionLifetimeSeconds });
  }
  return { token, expiresAt };
}

/** The session for a cookie token, or null when it is unknown, expired, idle too long or revoked. */
export async function getWebSession(token: string): Promise<WebSession | null> {
  if (!token || token.length > 100) return null;
  const tokenHash = hashToken(token);
  const now = nowSeconds();
  const databaseUrl = getDatabaseUrl();
  let session: MemorySession | null;
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)<Array<{ user_id: string; created_at: Date; last_seen_at: Date; expires_at: Date }>>`
      SELECT user_id, created_at, last_seen_at, expires_at FROM web_sessions WHERE token_hash = ${tokenHash}
    `;
    const row = rows[0];
    session = row
      ? {
          userId: row.user_id,
          createdAt: Math.floor(row.created_at.getTime() / 1000),
          lastSeenAt: Math.floor(row.last_seen_at.getTime() / 1000),
          expiresAt: Math.floor(row.expires_at.getTime() / 1000),
        }
      : null;
  } else {
    session = memorySessions.get(tokenHash) ?? null;
  }
  if (!session) return null;
  if (session.expiresAt <= now || session.lastSeenAt + webSessionIdleSeconds <= now) {
    await deleteWebSession(token);
    return null;
  }
  // Same rule as the apps' tokens: anything started at or before the revocation time is over.
  const revokedAfter = await getTokensRevokedAfter(session.userId);
  if (revokedAfter !== null && session.createdAt <= revokedAfter) {
    await deleteWebSession(token);
    return null;
  }
  if (session.lastSeenAt + touchIntervalSeconds <= now) await touchWebSession(tokenHash, now);
  return { userId: session.userId, createdAt: session.createdAt };
}

async function touchWebSession(tokenHash: string, now: number): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`UPDATE web_sessions SET last_seen_at = ${new Date(now * 1000)} WHERE token_hash = ${tokenHash}`;
    return;
  }
  const session = memorySessions.get(tokenHash);
  if (session) memorySessions.set(tokenHash, { ...session, lastSeenAt: now });
}

export async function deleteWebSession(token: string): Promise<void> {
  const tokenHash = hashToken(token);
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`DELETE FROM web_sessions WHERE token_hash = ${tokenHash}`;
    return;
  }
  memorySessions.delete(tokenHash);
}

export async function deleteWebSessionsForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (transaction) {
    await transaction`DELETE FROM web_sessions WHERE user_id = ${userId}`;
    return;
  }
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`DELETE FROM web_sessions WHERE user_id = ${userId}`;
    return;
  }
  for (const [hash, session] of memorySessions) if (session.userId === userId) memorySessions.delete(hash);
}

/** Removes ended sessions (daily clean-up). Returns how many were removed. */
export async function deleteExpiredWebSessions(): Promise<number> {
  const now = nowSeconds();
  const idleCutoff = new Date((now - webSessionIdleSeconds) * 1000);
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`
      DELETE FROM web_sessions WHERE expires_at <= NOW() OR last_seen_at <= ${idleCutoff} RETURNING user_id
    `;
    return rows.length;
  }
  let removed = 0;
  for (const [hash, session] of memorySessions) {
    if (session.expiresAt <= now || session.lastSeenAt + webSessionIdleSeconds <= now) {
      memorySessions.delete(hash);
      removed += 1;
    }
  }
  return removed;
}
