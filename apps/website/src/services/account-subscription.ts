import { restaurantLimits, subscriptionPlans, trialPlan, type AccountAccess, type SubscriptionPlanId } from "@roamenu/contracts";
import { hashClientIdentifier } from "@/lib/request-security";
import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";
import { getStorageNamespace } from "@/services/environment";

// Roamenu Biz subscriptions belong to the account: the one-month trial that starts with the first
// restaurant, then a store subscription (App Store or Google Play, through RevenueCat; see revenuecat.ts).

type SubscriptionRecord = {
  plan: SubscriptionPlanId;
  trialEndsAt: number | null;
  activeUntil: number | null;
  periodStartedAt?: number | null;
  store?: string | null;
};
type MemoryState = { subscriptions: Map<string, SubscriptionRecord>; trialClaims: Set<string> };

const dayMilliseconds = 24 * 60 * 60 * 1000;
const memory: MemoryState = ((globalThis as { __roamenuAccountSubscriptions?: MemoryState }).__roamenuAccountSubscriptions ??= {
  subscriptions: new Map(),
  trialClaims: new Set(),
});

export function isPlanId(value: unknown): value is SubscriptionPlanId {
  return typeof value === "string" && Object.hasOwn(subscriptionPlans, value);
}

function withPlan(status: AccountAccess["status"], plan: SubscriptionPlanId, endsAt: number, periodStartedAt: number | null = null): AccountAccess {
  return {
    status,
    plan,
    guestLanguageLimit: subscriptionPlans[plan].guestLanguages,
    endsAt: new Date(endsAt).toISOString(),
    periodStartsAt: periodStartedAt === null ? null : new Date(periodStartedAt).toISOString(),
  };
}

/** What an account may do at `now`, from its stored subscription. */
export function accessFromRecord(record: SubscriptionRecord | null, now: number = Date.now()): AccountAccess {
  const trialEndsAt = record?.trialEndsAt ?? null;
  const activeUntil = record?.activeUntil ?? null;
  if (!record || (trialEndsAt === null && activeUntil === null)) {
    return { status: "none", plan: null, guestLanguageLimit: subscriptionPlans[trialPlan].guestLanguages, endsAt: null };
  }
  if (activeUntil !== null && now < activeUntil) return withPlan("active", record.plan, activeUntil, record.periodStartedAt ?? null);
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
    SELECT plan, trial_ends_at, active_until, period_started_at, store FROM account_subscriptions WHERE user_id = ${userId}
  ` as Array<{ plan: string; trial_ends_at: Date | null; active_until: Date | null; period_started_at: Date | null; store: string | null }>;
  const row = rows[0];
  if (!row) return null;
  return {
    plan: isPlanId(row.plan) ? row.plan : "languages_10",
    trialEndsAt: row.trial_ends_at ? row.trial_ends_at.getTime() : null,
    activeUntil: row.active_until ? row.active_until.getTime() : null,
    periodStartedAt: row.period_started_at ? row.period_started_at.getTime() : null,
    store: row.store,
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

/** The subscription as the store reports it: the plan, when the paid time ends, and when the current month began. */
export type StoreSubscription = {
  plan: SubscriptionPlanId;
  activeUntil: number;
  periodStartedAt: number | null;
  store: string;
  storeReference: string | null;
};

/**
 * Records what the store says, keeping the trial. Called by the RevenueCat webhook and after a purchase.
 * The store is the source of truth, so this replaces whatever was there: renewals, upgrades,
 * downgrades, cancellations that run out, refunds.
 */
export async function applyStoreSubscription(userId: string, subscription: StoreSubscription): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    const existing = memory.subscriptions.get(userId);
    memory.subscriptions.set(userId, {
      plan: subscription.plan,
      trialEndsAt: existing?.trialEndsAt ?? null,
      activeUntil: subscription.activeUntil,
      periodStartedAt: subscription.periodStartedAt,
      store: subscription.store,
    });
    return;
  }
  await getDatabaseClient(databaseUrl)`
    INSERT INTO account_subscriptions (user_id, plan, active_until, period_started_at, store, store_reference, updated_at)
    VALUES (${userId}, ${subscription.plan}, ${new Date(subscription.activeUntil)},
      ${subscription.periodStartedAt === null ? null : new Date(subscription.periodStartedAt)}, ${subscription.store}, ${subscription.storeReference}, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      plan = EXCLUDED.plan, active_until = EXCLUDED.active_until, period_started_at = EXCLUDED.period_started_at,
      store = EXCLUDED.store, store_reference = EXCLUDED.store_reference, updated_at = NOW()
  `;
}

/**
 * Accounts whose trial or subscription ended more than `days` ago, with the restaurants they own:
 * after 60 days their restaurants are deleted (docs/restaurants.md).
 */
export async function lapsedOwners(days: number, now: number = Date.now()): Promise<string[]> {
  const cutoff = now - days * dayMilliseconds;
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    return [...memory.subscriptions.entries()]
      .filter(([, record]) => Math.max(record.trialEndsAt ?? 0, record.activeUntil ?? 0) < cutoff)
      .map(([userId]) => userId);
  }
  const rows = await getDatabaseClient(databaseUrl)`
    SELECT user_id FROM account_subscriptions
    WHERE GREATEST(COALESCE(trial_ends_at, '-infinity'), COALESCE(active_until, '-infinity')) < ${new Date(cutoff)}
  ` as Array<{ user_id: string }>;
  return rows.map((row) => row.user_id);
}
