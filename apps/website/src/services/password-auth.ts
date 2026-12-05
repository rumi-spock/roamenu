import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";

const keyLength = 64;
// OWASP's scrypt guidance: N=2^14, r=8, p=5 (16 MiB per hash). Older hashes used p=1 and are
// upgraded on the next successful sign-in.
const cost = 16_384;
const blockSize = 8;
const parallelization = 5;
const minimumPasswordLength = 12;
const maximumPasswordLength = 128;

type PasswordAccount = {
  userId: string;
  email: string;
  passwordHash: string;
  /** When the owner confirmed the email (email-verification.ts), or null. */
  emailVerifiedAt?: string | null;
};

const memoryAccounts = new Map<string, PasswordAccount>();

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function deriveKey(password: string, salt: Buffer, length: number, options: { N: number; r: number; p: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, length, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}

export function validatePassword(password: string): string | null {
  if (password.length < minimumPasswordLength) return `Password must be at least ${minimumPasswordLength} characters.`;
  if (password.length > maximumPasswordLength) return `Password must be ${maximumPasswordLength} characters or fewer.`;
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await deriveKey(password, salt, keyLength, { N: cost, r: blockSize, p: parallelization });
  return `scrypt$${cost}$${blockSize}$${parallelization}$${salt.toString("base64url")}$${derivedKey.toString("base64url")}`;
}

export function needsRehash(encodedHash: string): boolean {
  const [, encodedCost, encodedBlockSize, encodedParallelization] = encodedHash.split("$");
  return Number(encodedCost) !== cost || Number(encodedBlockSize) !== blockSize || Number(encodedParallelization) !== parallelization;
}

// Checked against when the email is unknown, so a missing account takes as long as a wrong password.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(32).toString("base64url"));
  return dummyHash;
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const [algorithm, encodedCost, encodedBlockSize, encodedParallelization, encodedSalt, encodedKey] = encodedHash.split("$");
  if (algorithm !== "scrypt" || !encodedCost || !encodedBlockSize || !encodedParallelization || !encodedSalt || !encodedKey) return false;

  const salt = Buffer.from(encodedSalt, "base64url");
  const expectedKey = Buffer.from(encodedKey, "base64url");
  const derivedKey = await deriveKey(password, salt, expectedKey.length, {
    N: Number(encodedCost),
    r: Number(encodedBlockSize),
    p: Number(encodedParallelization),
  });
  return derivedKey.length === expectedKey.length && timingSafeEqual(derivedKey, expectedKey);
}

export async function createPasswordAccount(email: string, password: string): Promise<{ userId: string; email: string }> {
  const normalisedEmail = normaliseEmail(email);
  const passwordHash = await hashPassword(password);
  const account = { userId: randomUUID(), email: normalisedEmail, passwordHash };
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    const sql = getDatabaseClient(databaseUrl);
    const rows = await sql<Array<{ user_id: string; email: string }>>`
      INSERT INTO password_accounts (user_id, email, password_hash)
      VALUES (${account.userId}, ${account.email}, ${account.passwordHash})
      RETURNING user_id, email
    `;
    if (!rows[0]) throw new Error("Unable to create the account.");
    return { userId: rows[0].user_id, email: rows[0].email };
  }

  if (memoryAccounts.has(normalisedEmail)) throw new Error("ACCOUNT_EXISTS");
  memoryAccounts.set(normalisedEmail, account);
  return { userId: account.userId, email: account.email };
}

export async function findPasswordAccount(email: string): Promise<PasswordAccount | null> {
  const normalisedEmail = normaliseEmail(email);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memoryAccounts.get(normalisedEmail) ?? null;
  const rows = await getDatabaseClient(databaseUrl)<Array<{ user_id: string; email: string; password_hash: string }>>`
    SELECT user_id, email, password_hash FROM password_accounts WHERE email = ${normalisedEmail} LIMIT 1
  `;
  const row = rows[0];
  return row ? { userId: row.user_id, email: row.email, passwordHash: row.password_hash } : null;
}

/** The password account of a user, or null (Google, Apple and mock users have none). */
export async function findPasswordAccountByUserId(userId: string): Promise<{ userId: string; email: string; emailVerified: boolean } | null> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    for (const account of memoryAccounts.values()) {
      if (account.userId === userId) return { userId, email: account.email, emailVerified: Boolean(account.emailVerifiedAt) };
    }
    return null;
  }
  const rows = await getDatabaseClient(databaseUrl)<Array<{ user_id: string; email: string; email_verified_at: Date | null }>>`
    SELECT user_id, email, email_verified_at FROM password_accounts WHERE user_id = ${userId} LIMIT 1
  `;
  const row = rows[0];
  return row ? { userId: row.user_id, email: row.email, emailVerified: row.email_verified_at !== null } : null;
}

/** Records that the account's owner proved they read its email (a confirmation or reset link). */
export async function markEmailVerified(userId: string, transaction: DatabaseTransaction | null): Promise<boolean> {
  if (transaction) {
    const rows = await transaction`
      UPDATE password_accounts SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE user_id = ${userId} RETURNING user_id
    `;
    return rows.length > 0;
  }
  for (const [email, account] of memoryAccounts) {
    if (account.userId === userId) {
      memoryAccounts.set(email, { ...account, emailVerifiedAt: account.emailVerifiedAt ?? new Date().toISOString() });
      return true;
    }
  }
  return false;
}

/** Replaces an account's password hash (password reset). Returns false when the account no longer exists. */
export async function setPasswordHash(userId: string, passwordHash: string, transaction: DatabaseTransaction | null): Promise<boolean> {
  if (transaction) {
    const rows = await transaction`UPDATE password_accounts SET password_hash = ${passwordHash} WHERE user_id = ${userId} RETURNING user_id`;
    return rows.length > 0;
  }
  for (const [email, account] of memoryAccounts) {
    if (account.userId === userId) {
      memoryAccounts.set(email, { ...account, passwordHash });
      return true;
    }
  }
  return false;
}

export async function authenticatePasswordAccount(email: string, password: string): Promise<{ userId: string; email: string } | null> {
  const databaseUrl = getDatabaseUrl();
  const account = await findPasswordAccount(email);

  if (!account) {
    await verifyPassword(password, await getDummyHash());
    return null;
  }
  if (!(await verifyPassword(password, account.passwordHash))) return null;
  if (needsRehash(account.passwordHash)) await upgradePasswordHash(account, password, databaseUrl);
  return { userId: account.userId, email: account.email };
}

async function upgradePasswordHash(account: PasswordAccount, password: string, databaseUrl: string | undefined): Promise<void> {
  const passwordHash = await hashPassword(password);
  if (databaseUrl) {
    // Matching on the old hash avoids overwriting a password that changed in the meantime.
    await getDatabaseClient(databaseUrl)`
      UPDATE password_accounts SET password_hash = ${passwordHash}
      WHERE user_id = ${account.userId} AND password_hash = ${account.passwordHash}
    `;
    return;
  }
  memoryAccounts.set(account.email, { ...account, passwordHash });
}

export async function deletePasswordAccountForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (transaction) {
    await transaction`DELETE FROM password_accounts WHERE user_id = ${userId}`;
    return;
  }
  for (const [email, account] of memoryAccounts) {
    if (account.userId === userId) memoryAccounts.delete(email);
  }
}
