import { restaurantLimits, type AccountAccess, type AccountUsage } from "@roamenu/contracts";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";

// Roamenu Biz allowances: menu uploads (AI scans) and edits (dishes re-translated) per period.
// The trial is one period with extra uploads, so a restaurant can scan all its menus. A paid month runs
// from the store's last renewal to the next one. Each guest language added counts as a language change.

export type UsageKind = "uploads" | "edits" | "languageChanges";

type Period = { start: number; end: number; uploadsLimit: number; editsLimit: number; languageChangesLimit: number };
type Counts = Record<UsageKind, number>;
const noUsage: Counts = { uploads: 0, edits: 0, languageChanges: 0 };

const dayMilliseconds = 24 * 60 * 60 * 1000;
const memory: Map<string, Counts> = ((globalThis as { __roamenuAccountUsage?: Map<string, Counts> }).__roamenuAccountUsage ??= new Map());

/** The period the account is in, or null when it can't change anything. */
export function usagePeriod(access: AccountAccess): Period | null {
  if (!access.endsAt || (access.status !== "trial" && access.status !== "active")) return null;
  const end = Date.parse(access.endsAt);
  const limits = { editsLimit: restaurantLimits.monthlyEdits, languageChangesLimit: restaurantLimits.monthlyLanguageChanges };
  if (access.status === "trial") {
    return { start: end - restaurantLimits.trialDays * dayMilliseconds, end, uploadsLimit: restaurantLimits.firstMonthUploads, ...limits };
  }
  return { start: paidPeriodStart(access, end), end, uploadsLimit: restaurantLimits.monthlyUploads, ...limits };
}

/** The store's last renewal; without one, a calendar month before the paid time ends. */
function paidPeriodStart(access: AccountAccess, end: number): number {
  const reported = access.periodStartsAt ? Date.parse(access.periodStartsAt) : NaN;
  if (Number.isFinite(reported) && reported < end && end - reported < 40 * dayMilliseconds) return reported;
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 1);
  return start.getTime();
}

function memoryKey(userId: string, start: number): string {
  return `${userId}|${start}`;
}

async function readCounts(userId: string, start: number): Promise<Counts> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return memory.get(memoryKey(userId, start)) ?? noUsage;
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT uploads_used, edits_used, language_changes_used FROM account_usage WHERE user_id = ${userId} AND period_start = ${new Date(start)}
  ` as Array<{ uploads_used: number; edits_used: number; language_changes_used: number }>;
  return { uploads: rows[0]?.uploads_used ?? 0, edits: rows[0]?.edits_used ?? 0, languageChanges: rows[0]?.language_changes_used ?? 0 };
}

export async function getAccountUsage(userId: string, access: AccountAccess): Promise<AccountUsage> {
  const period = usagePeriod(access);
  if (!period) return { periodEndsAt: null, uploadsUsed: 0, uploadsLimit: 0, editsUsed: 0, editsLimit: 0, languageChangesUsed: 0, languageChangesLimit: 0 };
  const counts = await readCounts(userId, period.start);
  return {
    periodEndsAt: new Date(period.end).toISOString(),
    uploadsUsed: counts.uploads,
    uploadsLimit: period.uploadsLimit,
    editsUsed: counts.edits,
    editsLimit: period.editsLimit,
    languageChangesUsed: counts.languageChanges,
    languageChangesLimit: period.languageChangesLimit,
  };
}

export type UsageReservation = { allowed: true; release: () => Promise<void> } | { allowed: false; remaining: number; limit: number };

/**
 * Uses `amount` uploads or edits when that many are left; nothing otherwise. The check and the update
 * are one statement, so two requests at once can't both take the last one. `release` gives them back,
 * for when the AI call fails.
 */
export async function reserveUsage(userId: string, access: AccountAccess, kind: UsageKind, amount: number): Promise<UsageReservation> {
  const period = usagePeriod(access);
  if (!period) return { allowed: false, remaining: 0, limit: 0 };
  const limit = kind === "uploads" ? period.uploadsLimit : kind === "edits" ? period.editsLimit : period.languageChangesLimit;
  const databaseUrl = getDatabaseUrl();

  if (!databaseUrl) {
    const key = memoryKey(userId, period.start);
    const counts = memory.get(key) ?? noUsage;
    if (counts[kind] + amount > limit) return { allowed: false, remaining: Math.max(0, limit - counts[kind]), limit };
    memory.set(key, { ...counts, [kind]: counts[kind] + amount });
    return {
      allowed: true,
      release: async () => {
        const current = memory.get(key) ?? noUsage;
        memory.set(key, { ...current, [kind]: Math.max(0, current[kind] - amount) });
      },
    };
  }

  const sql = getDatabaseClient(databaseUrl);
  const start = new Date(period.start);
  await sql`INSERT INTO account_usage (user_id, period_start) VALUES (${userId}, ${start}) ON CONFLICT DO NOTHING`;
  // The column name can't be a parameter, so each kind has its own statement.
  const updated = kind === "uploads"
    ? await sql`UPDATE account_usage SET uploads_used = uploads_used + ${amount} WHERE user_id = ${userId} AND period_start = ${start} AND uploads_used + ${amount} <= ${limit} RETURNING user_id`
    : kind === "edits"
      ? await sql`UPDATE account_usage SET edits_used = edits_used + ${amount} WHERE user_id = ${userId} AND period_start = ${start} AND edits_used + ${amount} <= ${limit} RETURNING user_id`
      : await sql`UPDATE account_usage SET language_changes_used = language_changes_used + ${amount} WHERE user_id = ${userId} AND period_start = ${start} AND language_changes_used + ${amount} <= ${limit} RETURNING user_id`;
  if (updated.length === 0) {
    const counts = await readCounts(userId, period.start);
    return { allowed: false, remaining: Math.max(0, limit - counts[kind]), limit };
  }
  return {
    allowed: true,
    release: async () => {
      if (kind === "uploads") {
        await sql`UPDATE account_usage SET uploads_used = GREATEST(uploads_used - ${amount}, 0) WHERE user_id = ${userId} AND period_start = ${start}`;
      } else if (kind === "edits") {
        await sql`UPDATE account_usage SET edits_used = GREATEST(edits_used - ${amount}, 0) WHERE user_id = ${userId} AND period_start = ${start}`;
      } else {
        await sql`UPDATE account_usage SET language_changes_used = GREATEST(language_changes_used - ${amount}, 0) WHERE user_id = ${userId} AND period_start = ${start}`;
      }
    },
  };
}

export async function deleteAccountUsageForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (!transaction) {
    for (const key of memory.keys()) if (key.startsWith(`${userId}|`)) memory.delete(key);
    return;
  }
  await transaction`DELETE FROM account_usage WHERE user_id = ${userId}`;
}
