import { hashClientIdentifier } from "@/lib/request-security";
import { getDatabaseClient, getDatabaseUrl, toJsonParameter } from "@/services/database-client";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { getStorageNamespace } from "./environment";

const minuteMilliseconds = 60_000;
const dailyWindowMilliseconds = 24 * 60 * minuteMilliseconds;
const scanAttemptsPerAllowedScan = 3;
const memoryRequests = new Map<string, number[]>();

export type RateLimitRule = { namespace: string; limit: number; windowMs: number };
export type RequestReservation = { allowed: boolean; release: () => Promise<void> };

// Per-network limits stay generous because diners on shared Wi-Fi or mobile networks share one public IP.
export const rateLimitRules = {
  passwordRegistration: { namespace: "auth-register-client", limit: 30, windowMs: 60 * minuteMilliseconds },
  passwordLoginClient: { namespace: "auth-login-client", limit: 50, windowMs: 15 * minuteMilliseconds },
  passwordLoginEmail: { namespace: "auth-login-email", limit: 10, windowMs: 15 * minuteMilliseconds },
  // Reset emails: few per address, so nobody can flood an inbox; the network limit stops sweeps across addresses.
  passwordResetRequestClient: { namespace: "auth-reset-request-client", limit: 20, windowMs: 60 * minuteMilliseconds },
  passwordResetRequestEmail: { namespace: "auth-reset-request-email", limit: 3, windowMs: 60 * minuteMilliseconds },
  passwordResetClient: { namespace: "auth-reset-client", limit: 30, windowMs: 15 * minuteMilliseconds },
  socialLogin:{ namespace: "auth-social-client", limit: 60, windowMs: 15 * minuteMilliseconds },
  // Email confirmation: a few emails per account, so nobody can flood an inbox; guesses at links per network.
  emailVerificationUser: { namespace: "email-verification-user", limit: 5, windowMs: 60 * minuteMilliseconds },
  emailVerificationConfirmClient: { namespace: "email-verification-confirm-client", limit: 30, windowMs: 15 * minuteMilliseconds },
  // Web sign-in starts (Google and Apple redirects) and sign-outs: generous, they only stop floods.
  webSignInStartClient: { namespace: "web-sign-in-start-client", limit: 60, windowMs: 15 * minuteMilliseconds },
  menuShareCreation: { namespace: "menu-share-create-user", limit: 50, windowMs: dailyWindowMilliseconds },
  // Roamenu Biz edits, including draft saves. Owners never come near this; it stops runaway clients.
  restaurantChanges: { namespace: "restaurant-change-user", limit: 2_000, windowMs: dailyWindowMilliseconds },
} satisfies Record<string, RateLimitRule>;

function keyFor(identifier: string, namespace: string): string {
  return hashClientIdentifier(`${getStorageNamespace()}${namespace}:${identifier}`);
}

export async function reserveRequest(rule: RateLimitRule, identifier: string): Promise<RequestReservation> {
  const key = keyFor(identifier, rule.namespace);
  const now = Date.now();
  const cutoff = now - rule.windowMs;
  const databaseUrlValue = getDatabaseUrl();

  if (!databaseUrlValue) {
    const recentRequests = (memoryRequests.get(key) ?? []).filter((time) => time > cutoff);
    if (recentRequests.length >= rule.limit) {
      memoryRequests.set(key, recentRequests);
      return { allowed: false, release: async () => undefined };
    }
    memoryRequests.set(key, [...recentRequests, now]);
    return { allowed: true, release: async () => releaseMemoryRequest(key, now) };
  }

  const database = getDatabaseClient(databaseUrlValue);
  // The row lock serialises concurrent reservations for the same key, so the limit check is exact.
  const allowed = await database.begin(async (transaction) => {
    await transaction`
      INSERT INTO scan_rate_limits (client_key, request_times, updated_at)
      VALUES (${key}, '[]'::jsonb, NOW())
      ON CONFLICT (client_key) DO NOTHING
    `;
    const rows = await transaction`SELECT request_times FROM scan_rate_limits WHERE client_key = ${key} FOR UPDATE` as Array<{ request_times: unknown }>;
    const recentRequests = toRequestTimes(rows[0]?.request_times).filter((time) => time > cutoff);
    if (recentRequests.length >= rule.limit) return false;
    await transaction`
      UPDATE scan_rate_limits
      SET request_times = ${toJsonParameter(transaction, [...recentRequests, now])}, updated_at = NOW()
      WHERE client_key = ${key}
    `;
    return true;
  });
  return { allowed, release: allowed ? () => releaseDatabaseRequest(databaseUrlValue, key, now) : async () => undefined };
}

export async function allowRequest(rule: RateLimitRule, identifier: string): Promise<boolean> {
  return (await reserveRequest(rule, identifier)).allowed;
}

function releaseMemoryRequest(key: string, time: number): void {
  const requestTimes = memoryRequests.get(key);
  const index = requestTimes?.indexOf(time) ?? -1;
  if (requestTimes && index >= 0) requestTimes.splice(index, 1);
}

async function releaseDatabaseRequest(databaseUrlValue: string, key: string, time: number): Promise<void> {
  await getDatabaseClient(databaseUrlValue).begin(async (transaction) => {
    const rows = await transaction`SELECT request_times FROM scan_rate_limits WHERE client_key = ${key} FOR UPDATE` as Array<{ request_times: unknown }>;
    const requestTimes = toRequestTimes(rows[0]?.request_times);
    const index = requestTimes.indexOf(time);
    if (index < 0) return;
    requestTimes.splice(index, 1);
    await transaction`
      UPDATE scan_rate_limits
      SET request_times = ${toJsonParameter(transaction, requestTimes)}, updated_at = NOW()
      WHERE client_key = ${key}
    `;
  });
}

function toRequestTimes(value: unknown): number[] {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed.filter((time): time is number => typeof time === "number") : [];
}

export type AiScanReservation =
  | { access: "allowed"; release: () => Promise<void> }
  | { access: "rate-limited"; limit: "user" | "global" | "attempts" };

// Successful scans count toward the quotas; failed scans are refunded via release().
export async function reserveAiScan(userId: string): Promise<AiScanReservation> {
  const config = getMenuScanConfig();
  const user = `user:${userId}`;
  // Attempts are never refunded, so repeatedly failing scans still hit a daily ceiling.
  const attempts = await reserveRequest({ namespace: "mobile-scan-attempts-daily-user", limit: config.dailyUserRequests * scanAttemptsPerAllowedScan, windowMs: dailyWindowMilliseconds }, user);
  if (!attempts.allowed) return { access: "rate-limited", limit: "attempts" };
  const userQuota = await reserveRequest({ namespace: "mobile-authenticated-daily-user", limit: config.dailyUserRequests, windowMs: dailyWindowMilliseconds }, user);
  if (!userQuota.allowed) {
    await attempts.release();
    return { access: "rate-limited", limit: "user" };
  }
  // Caps the total daily AI spend across all users, whatever networks they scan from.
  const globalQuota = await reserveRequest({ namespace: "mobile-scan-daily-global", limit: config.dailyGlobalRequests, windowMs: dailyWindowMilliseconds }, "all-users");
  if (!globalQuota.allowed) {
    await userQuota.release();
    await attempts.release();
    return { access: "rate-limited", limit: "global" };
  }
  return {
    access: "allowed",
    release: async () => {
      await userQuota.release();
      await globalQuota.release();
    },
  };
}

// The longest rule window is one day, so a row untouched for longer only holds expired request times.
const staleRateLimitMilliseconds = dailyWindowMilliseconds + 60 * minuteMilliseconds;

/** Deletes rate-limit records with no request inside any window and returns how many were removed. */
export async function deleteStaleRateLimits(): Promise<number> {
  const databaseUrl = getDatabaseUrl();
  const cutoff = Date.now() - staleRateLimitMilliseconds;
  if (databaseUrl) {
    const rows = await getDatabaseClient(databaseUrl)`DELETE FROM scan_rate_limits WHERE updated_at < ${new Date(cutoff)} RETURNING client_key`;
    return rows.length;
  }
  let removed = 0;
  for (const [key, requestTimes] of memoryRequests) {
    if (requestTimes.every((time) => time < cutoff)) {
      memoryRequests.delete(key);
      removed += 1;
    }
  }
  return removed;
}
