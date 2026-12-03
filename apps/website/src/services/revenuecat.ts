import { timingSafeEqual } from "node:crypto";
import { planForProduct } from "@roamenu/contracts";
import { applyStoreSubscription, type StoreSubscription } from "@/services/account-subscription";
import { isProductionEnvironment } from "@/services/environment";

// Roamenu Biz store subscriptions through RevenueCat (docs/restaurants.md, phase E). The app buys with
// the RevenueCat SDK, using our user ID as RevenueCat's app user ID. The server never trusts what the app
// says it bought: after a webhook or a purchase it asks RevenueCat for the subscriber's current state,
// as RevenueCat recommends, so events arriving late or out of order can't leave the wrong plan behind.

export class StoreNotConfiguredError extends Error {}

const apiBase = "https://api.revenuecat.com/v1";

/** RevenueCat sends the value set in its dashboard as the Authorization header of every webhook. */
export function isRevenueCatWebhookAuthorised(request: Request): boolean {
  const secret = process.env.REVENUECAT_WEBHOOK_AUTH?.trim();
  if (!secret) return false;
  const expected = Buffer.from(secret);
  const actual = Buffer.from(request.headers.get("authorization")?.trim() ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Sandbox purchases (TestFlight, test accounts, Apple's app review) count outside production. In
 * production only with REVENUECAT_ALLOW_SANDBOX=1, which App Review needs while a version is in review.
 */
function sandboxAllowed(): boolean {
  return !isProductionEnvironment() || process.env.REVENUECAT_ALLOW_SANDBOX === "1";
}

/** The IDs RevenueCat uses for a user that may be ours: anonymous ones never are. */
export function ownUserIds(ids: Array<unknown>): string[] {
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0 && !id.startsWith("$RCAnonymousID:")))];
}

type RevenueCatSubscription = {
  expires_date?: string | null;
  purchase_date?: string | null;
  store?: string | null;
  is_sandbox?: boolean;
  refunded_at?: string | null;
  store_transaction_id?: string | null;
};

/**
 * The subscription that counts, from RevenueCat's `subscriber.subscriptions`: one of our products, the
 * one paid furthest ahead. Expired ones count too (their end date is in the past), so access ends when
 * it should. Null when the account never bought one.
 */
export function storeSubscriptionFrom(subscriptions: unknown, allowSandbox = sandboxAllowed()): StoreSubscription | null {
  if (!subscriptions || typeof subscriptions !== "object") return null;
  let best: StoreSubscription | null = null;
  for (const [productId, raw] of Object.entries(subscriptions as Record<string, RevenueCatSubscription>)) {
    const plan = planForProduct(productId);
    if (!plan || !raw || typeof raw !== "object") continue;
    if (raw.is_sandbox && !allowSandbox) continue;
    const expires = raw.expires_date ? Date.parse(raw.expires_date) : NaN;
    if (!Number.isFinite(expires)) continue;
    // A refund ends access at once.
    const refunded = raw.refunded_at ? Date.parse(raw.refunded_at) : NaN;
    const activeUntil = Number.isFinite(refunded) ? Math.min(expires, refunded) : expires;
    const purchased = raw.purchase_date ? Date.parse(raw.purchase_date) : NaN;
    if (best && best.activeUntil >= activeUntil) continue;
    best = {
      plan,
      activeUntil,
      periodStartedAt: Number.isFinite(purchased) ? purchased : null,
      store: typeof raw.store === "string" ? raw.store : "unknown",
      storeReference: typeof raw.store_transaction_id === "string" ? raw.store_transaction_id : null,
    };
  }
  return best;
}

export function isStoreConfigured(): boolean {
  return Boolean(process.env.REVENUECAT_SECRET_API_KEY?.trim());
}

/** Asks RevenueCat for the subscriber's current subscriptions (`subscriber.subscriptions`). */
async function fetchSubscriptions(userId: string): Promise<unknown> {
  const apiKey = process.env.REVENUECAT_SECRET_API_KEY?.trim();
  if (!apiKey) throw new StoreNotConfiguredError("REVENUECAT_SECRET_API_KEY is not set.");
  const response = await fetch(`${apiBase}/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`RevenueCat returned HTTP ${response.status}`);
  const body = await response.json() as { subscriber?: { subscriptions?: unknown } };
  return body.subscriber?.subscriptions;
}

/**
 * Brings the account's subscription up to date from RevenueCat. Returns what it found, or null when
 * the account never subscribed (then nothing changes, and the trial stands).
 */
export async function syncStoreSubscription(userId: string, fetcher: (userId: string) => Promise<unknown> = fetchSubscriptions): Promise<StoreSubscription | null> {
  const subscription = storeSubscriptionFrom(await fetcher(userId));
  if (subscription) await applyStoreSubscription(userId, subscription);
  return subscription;
}
