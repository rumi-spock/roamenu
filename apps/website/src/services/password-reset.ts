import { createHash, randomBytes } from "node:crypto";
import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { findPasswordAccount, hashPassword, markEmailVerified, setPasswordHash } from "@/services/password-auth";
import { revokeUserTokens } from "@/services/token-revocation-store";

/** How long a reset link works. Short, because whoever reads the email can take over the account. */
export const resetLinkLifetimeMinutes = 60;

type MemoryResetToken = { userId: string; expiresAt: number };
const memoryTokens = new Map<string, MemoryResetToken>();

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Creates a reset token for the email's password account, replacing any earlier one, and returns it
 * (only its hash is stored). Returns null when no password account uses the email: the caller must
 * answer the same either way, so nobody can find out which emails have accounts.
 */
export async function createPasswordResetToken(email: string): Promise<{ token: string; email: string } | null> {
  const account = await findPasswordAccount(email);
  if (!account) return null;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + resetLinkLifetimeMinutes * 60_000;
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl)`
      INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
      VALUES (${tokenHash}, ${account.userId}, ${new Date(expiresAt)})
      ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, created_at = NOW()
    `;
  } else {
    for (const [hash, entry] of memoryTokens) if (entry.userId === account.userId) memoryTokens.delete(hash);
    memoryTokens.set(tokenHash, { userId: account.userId, expiresAt });
  }
  return { token, email: account.email };
}

/**
 * Sets a new password with a reset token. The token works once; afterwards every earlier sign-in token
 * for the account stops working, so whoever knew the old password is signed out everywhere. The email
 * counts as confirmed, since the link reached it.
 * Returns false for an unknown, used or expired token. The password must already be validated.
 */
export async function resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
  if (!token || token.length > 200) return false;
  const tokenHash = hashToken(token);
  const passwordHash = await hashPassword(newPassword);
  const revokedAfterSeconds = Math.floor(Date.now() / 1000);
  const databaseUrl = getDatabaseUrl();

  if (!databaseUrl) {
    const entry = memoryTokens.get(tokenHash);
    memoryTokens.delete(tokenHash);
    if (!entry || entry.expiresAt <= Date.now()) return false;
    if (!(await setPasswordHash(entry.userId, passwordHash, null))) return false;
    await markEmailVerified(entry.userId, null);
    await revokeUserTokens(entry.userId, revokedAfterSeconds, null);
    return true;
  }

  return getDatabaseClient(databaseUrl).begin(async (transaction) => {
    // Deleting first makes the token single-use even when two requests race.
    const rows = await transaction<Array<{ user_id: string }>>`
      DELETE FROM password_reset_tokens WHERE token_hash = ${tokenHash} AND expires_at > NOW() RETURNING user_id
    `;
    const userId = rows[0]?.user_id;
    if (!userId) return false;
    if (!(await setPasswordHash(userId, passwordHash, transaction))) return false;
    // The link reached the account's inbox, which is all email confirmation proves.
    await markEmailVerified(userId, transaction);
    await revokeUserTokens(userId, revokedAfterSeconds, transaction);
    return true;
  });
}

/** Removes expired reset tokens (daily clean-up). Returns how many were removed. */
export async function deleteExpiredPasswordResetTokens(): Promise<number> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM password_reset_tokens WHERE expires_at <= NOW() RETURNING user_id`;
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
