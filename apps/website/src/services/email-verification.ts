import { createHash, randomBytes } from "node:crypto";
import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { findPasswordAccountByUserId, markEmailVerified } from "@/services/password-auth";

// Password accounts confirm their email before they can own a restaurant, so nobody can register with a
// restaurant's address and run its menus. Google and Apple accounts arrive with a verified email (the
// Google route refuses unverified ones; Apple only issues verified or relay addresses), and mock users
// exist only in development. Links work like password reset links: one live link per account, only a
// hash is stored, and the token travels after `#` so it stays out of logs.

/** How long a confirmation link works. Longer than a reset link: it can't take over an account. */
export const verificationLinkLifetimeHours = 24;

type MemoryToken = { userId: string; expiresAt: number };
const memoryTokens = new Map<string, MemoryToken>();

const providerPrefixes = ["google-", "apple-", "mock-"];

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Whether the user's email is confirmed: always for Google, Apple and mock users. */
export async function isEmailVerified(userId: string): Promise<boolean> {
  if (providerPrefixes.some((prefix) => userId.startsWith(prefix))) return true;
  return (await findPasswordAccountByUserId(userId))?.emailVerified ?? false;
}

/**
 * A new confirmation token for a password account that still needs one, replacing any earlier link.
 * Null when the account is already confirmed or isn't a password account.
 */
export async function createEmailVerificationToken(userId: string): Promise<{ token: string; email: string } | null> {
  const account = await findPasswordAccountByUserId(userId);
  if (!account || account.emailVerified) return null;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + verificationLinkLifetimeHours * 60 * 60 * 1000;
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`
      INSERT INTO email_verification_tokens (token_hash, user_id, expires_at)
      VALUES (${tokenHash}, ${userId}, ${new Date(expiresAt)})
      ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, created_at = NOW()
    `;
  } else {
    for (const [hash, entry] of memoryTokens) if (entry.userId === userId) memoryTokens.delete(hash);
    memoryTokens.set(tokenHash, { userId, expiresAt });
  }
  return { token, email: account.email };
}

/** Confirms the email a token was sent to. The token works once. False for unknown, used or expired tokens. */
export async function confirmEmailWithToken(token: string): Promise<boolean> {
  if (!token || token.length > 200) return false;
  const tokenHash = hashToken(token);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const entry = memoryTokens.get(tokenHash);
    memoryTokens.delete(tokenHash);
    if (!entry || entry.expiresAt <= Date.now()) return false;
    return markEmailVerified(entry.userId, null);
  }
  return getDatabaseClient(databaseUrl).begin(async (transaction) => {
    const rows = await transaction<Array<{ user_id: string }>>`
      DELETE FROM email_verification_tokens WHERE token_hash = ${tokenHash} AND expires_at > NOW() RETURNING user_id
    `;
    const userId = rows[0]?.user_id;
    return userId ? markEmailVerified(userId, transaction) : false;
  });
}

/** Removes expired confirmation tokens (daily clean-up). Returns how many were removed. */
export async function deleteExpiredEmailVerificationTokens(): Promise<number> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM email_verification_tokens WHERE expires_at <= NOW() RETURNING user_id`;
    return rows.length;
  }
  let removed = 0;
  for (const [hash, entry] of memoryTokens) {
    if (entry.expiresAt <= Date.now()) {
      memoryTokens.delete(hash);
      removed += 1;
    }
  }
  return removed;
}
