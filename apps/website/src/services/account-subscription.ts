import { restaurantLimits, subscriptionPlans, trialPlan, type AccountAccess, type SubscriptionPlanId } from "@roamenu/contracts";
import { hashClientIdentifier } from "@/lib/request-security";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";
import { getStorageNamespace } from "@/services/environment";

// Roamenu Biz subscriptions belong to the account. Until store purchases arrive (docs/restaurants.md,
// phase E), the only way in is the one-month trial that starts with the first restaurant.

type SubscriptionRecord = { plan: SubscriptionPlanId; trialEndsAt: number | null; activeUntil: number | null };
type MemoryState = { subscriptions: Map<string, SubscriptionRecord>; trialClaims: Set<string> };

const dayMilliseconds = 24 * 60 * 60 * 1000;
const memory: MemoryState = ((globalThis as { __roamenuAccountSubscriptions?: MemoryState }).__roamenuAccountSubscriptions ??= {
  subscriptions: new Map(),
  trialClaims: new Set(),
});

function isPlanId(value: unknown): value is SubscriptionPlanId {
  return typeof value === "string" && Object.hasOwn(subscriptionPlans, value);
}

function withPlan(status: AccountAccess["status"], plan: SubscriptionPlanId, endsAt: number): AccountAccess {
  return { status, plan, guestLanguageLimit: subscriptionPlans[plan].guestLanguages, endsAt: new Date(endsAt).toISOString() };
}

/** What an account may do at `now`, from its stored subscription. */
export function accessFromRecord(record: SubscriptionRecord | null, now: number = Date.now()): AccountAccess {
  const trialEndsAt = record?.trialEndsAt ?? null;
  const activeUntil = record?.activeUntil ?? null;
  if (!record || (trialEndsAt === null && activeUntil === null)) {
    return { status: "none", plan: null, guestLanguageLimit: subscriptionPlans[trialPlan].guestLanguages, endsAt: null };
  }
  if (activeUntil !== null && now < activeUntil) return withPlan("active", record.plan, activeUntil);
  if (trialEndsAt !== null && now < trialEndsAt) return withPlan("trial", trialPlan, trialEndsAt);

  // Ended: whichever came last decides the plan the owner had.
  const paidLast = activeUntil !== null && (trialEndsAt === null || activeUntil >= trialEndsAt);
  const endedAt = paidLast ? (activeUntil as number) : (trialEndsAt as number);
  const plan = paidLast ? record.plan : trialPlan;
  const status = now - endedAt < restaurantLimits.offlineAfterDays * dayMilliseconds ? "grace" : "offline";
  return withPlan(status, plan, endedAt);
}

function trialClaimKey(userId: string): string {
  return hashClientIdentifier(`${getStorageNamespace()}restaurant-trial:${userId}`);
}

type Executor = DatabaseTransaction | ReturnType<typeof getDatabaseClient>;

async function readRecord(userId: string, executor: Executor | null): Promise<SubscriptionRecord | null> {
  if (!executor) return memory.subscriptions.get(userId) ?? null;
  const rows = await executor`
    SELECT plan, trial_ends_at, active_until FROM account_subscriptions WHERE user_id = ${userId}
  ` as Array<{ plan: string; trial_ends_at: Date | null; active_until: Date | null }>;
  const row = rows[0];
  if (!row) return null;
  return {
    plan: isPlanId(row.plan) ? row.plan : "languages_10",
    trialEndsAt: row.trial_ends_at ? row.trial_ends_at.getTime() : null,
    activeUntil: row.active_until ? row.active_until.getTime() : null,
  };
}

/** Pass the transaction when called inside one, so the result sees its writes. */
export async function getAccountAccess(userId: string, transaction?: DatabaseTransaction | null): Promise<AccountAccess> {
  const databaseUrl = getDatabaseUrl();
  const executor = transaction ?? (databaseUrl ? getDatabaseClient(databaseUrl) : null);
  return accessFromRecord(await readRecord(userId, executor));
}

/**
 * Starts the account's one trial. Returns false when the account has had one, even under an account
 * deleted since. Call it inside the transaction that creates the first restaurant.
 */
export async function startTrial(userId: string, transaction: DatabaseTransaction | null, now: number = Date.now()): Promise<boolean> {
  const claimKey = trialClaimKey(userId);
  const trialEndsAt = now + restaurantLimits.trialDays * dayMilliseconds;
  if (!transaction) {
    if (memory.trialClaims.has(claimKey) || memory.subscriptions.has(userId)) return false;
    memory.trialClaims.add(claimKey);
    memory.subscriptions.set(userId, { plan: trialPlan, trialEndsAt, activeUntil: null });
    return true;
  }
  const claimed = await transaction`
    INSERT INTO trial_claims (claim_key) VALUES (${claimKey}) ON CONFLICT (claim_key) DO NOTHING RETURNING claim_key
  `;
  if (claimed.length === 0) return false;
  const inserted = await transaction`
    INSERT INTO account_subscriptions (user_id, plan, trial_ends_at)
    VALUES (${userId}, ${trialPlan}, ${new Date(trialEndsAt)})
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id
  `;
  return inserted.length > 0;
}

/** Removes the subscription record with the account. The trial claim stays (see migration 0005). */
export async function deleteAccountSubscriptionForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (!transaction) {
    memory.subscriptions.delete(userId);
    return;
  }
  await transaction`DELETE FROM account_subscriptions WHERE user_id = ${userId}`;
}
