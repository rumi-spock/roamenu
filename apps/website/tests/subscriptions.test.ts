import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { planForProduct, type AccountAccess } from "@roamenu/contracts";
import { POST as mockSubscription } from "../src/app/api/account/subscription/mock/route";
import { POST as refreshSubscription } from "../src/app/api/account/subscription/refresh/route";
import { GET as cleanup } from "../src/app/api/cron/cleanup/route";
import { PATCH as patchRestaurant } from "../src/app/api/restaurants/[restaurantId]/route";
import { POST as webhook } from "../src/app/api/webhooks/revenuecat/route";
import { getAccountAccess } from "../src/services/account-subscription";
import { getAccountUsage, usagePeriod } from "../src/services/account-usage";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { ownUserIds, storeSubscriptionFrom } from "../src/services/revenuecat";
import { createRestaurant, getGuestRestaurant, getRestaurantForMember } from "../src/services/restaurant-store";

const day = 24 * 60 * 60 * 1000;
const iso = (time: number) => new Date(time).toISOString();

function owner() {
  const userId = `user-${randomUUID()}`;
  return { userId, token: createMobileAuthToken({ id: userId }) };
}

function call(url: string, token: string | null, method = "POST", body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Answers RevenueCat's GET /v1/subscribers with these subscriptions, and records the calls. */
function stubRevenueCat(subscriptions: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    expect(String(input)).toMatch(/^https:\/\/api\.revenuecat\.com\/v1\/subscribers\//);
    return new Response(JSON.stringify({ subscriber: { subscriptions } }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("store products", () => {
  it("map to plans, including Google Play base plans", () => {
    expect(planForProduct("roamenu_biz_20_monthly")).toBe("languages_20");
    expect(planForProduct("roamenu_biz_all_monthly:monthly")).toBe("languages_all");
    expect(planForProduct("something_else")).toBeNull();
  });

  it("pick the subscription paid furthest ahead, ending refunds at once", () => {
    const now = Date.UTC(2026, 11, 3);
    const subscriptions = {
      roamenu_biz_10_monthly: { expires_date: iso(now - day), purchase_date: iso(now - 31 * day), store: "app_store" },
      roamenu_biz_20_monthly: { expires_date: iso(now + 20 * day), purchase_date: iso(now - 10 * day), store: "app_store", store_transaction_id: "t1" },
      other_app_product: { expires_date: iso(now + 99 * day) },
    };
    expect(storeSubscriptionFrom(subscriptions, true)).toEqual({ plan: "languages_20", activeUntil: now + 20 * day, periodStartedAt: now - 10 * day, store: "app_store", storeReference: "t1" });
    const refunded = { roamenu_biz_20_monthly: { ...subscriptions.roamenu_biz_20_monthly, refunded_at: iso(now - 2 * day) } };
    expect(storeSubscriptionFrom(refunded, true)?.activeUntil).toBe(now - 2 * day);
    expect(storeSubscriptionFrom({ roamenu_biz_20_monthly: { ...subscriptions.roamenu_biz_20_monthly, is_sandbox: true } }, false)).toBeNull();
    expect(storeSubscriptionFrom(undefined)).toBeNull();
  });

  it("never treat anonymous RevenueCat users as ours", () => {
    expect(ownUserIds(["user-1", "$RCAnonymousID:abc", null, "user-1", "user-2"])).toEqual(["user-1", "user-2"]);
  });
});

describe("billing months", () => {
  it("reset allowances on the store's renewal date", () => {
    const access: AccountAccess = { status: "active", plan: "languages_10", guestLanguageLimit: 10, endsAt: "2027-02-10T09:00:00.000Z", periodStartsAt: "2027-01-10T09:00:00.000Z" };
    expect(usagePeriod(access)).toMatchObject({ start: Date.parse("2027-01-10T09:00:00.000Z"), uploadsLimit: 1, editsLimit: 10, languageChangesLimit: 2 });
    // Without a renewal date, one calendar month before the paid time ends.
    expect(usagePeriod({ ...access, periodStartsAt: null })?.start).toBe(Date.parse("2027-01-10T09:00:00.000Z"));
  });
});

describe("RevenueCat webhook", () => {
  const event = (userId: string) => ({ api_version: "1.0", event: { id: "e1", type: "INITIAL_PURCHASE", app_user_id: userId, original_app_user_id: "$RCAnonymousID:x", aliases: [userId] } });

  it("is refused without the configured secret", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "hook-secret");
    expect((await webhook(call("http://localhost/api/webhooks/revenuecat", null, "POST", event("u"), { Authorization: "wrong" }))).status).toBe(401);
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "");
    expect((await webhook(call("http://localhost/api/webhooks/revenuecat", null, "POST", event("u"), { Authorization: "" }))).status).toBe(401);
  });

  it("reads the subscriber back from RevenueCat and records the plan", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "hook-secret");
    vi.stubEnv("REVENUECAT_SECRET_API_KEY", "sk_test");
    const { userId } = owner();
    const fetchMock = stubRevenueCat({ roamenu_biz_20_monthly: { expires_date: iso(Date.now() + 25 * day), purchase_date: iso(Date.now() - 5 * day), store: "play_store" } });
    const response = await webhook(call("http://localhost/api/webhooks/revenuecat", null, "POST", event(userId), { Authorization: "hook-secret" }));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://api.revenuecat.com/v1/subscribers/${userId}`);
    await expect(getAccountAccess(userId)).resolves.toMatchObject({ status: "active", plan: "languages_20", guestLanguageLimit: 20 });
  });

  it("answers 503, so RevenueCat retries, until the secret key is set", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "hook-secret");
    vi.stubEnv("REVENUECAT_SECRET_API_KEY", "");
    expect((await webhook(call("http://localhost/api/webhooks/revenuecat", null, "POST", event("u"), { Authorization: "hook-secret" }))).status).toBe(503);
  });
});

describe("after a purchase", () => {
  it("the app's refresh brings the new plan in at once", async () => {
    vi.stubEnv("REVENUECAT_SECRET_API_KEY", "sk_test");
    const { userId, token } = owner();
    await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    stubRevenueCat({ roamenu_biz_10_monthly: { expires_date: iso(Date.now() + 30 * day), purchase_date: iso(Date.now()), store: "app_store" } });
    const response = await refreshSubscription(call("http://localhost/api/account/subscription/refresh", token));
    expect(await response.json()).toMatchObject({ access: { status: "active", plan: "languages_10" }, usage: { uploadsLimit: 1, uploadsUsed: 0 } });
  });

  it("is unavailable until the store is set up", async () => {
    vi.stubEnv("REVENUECAT_SECRET_API_KEY", "");
    const { token } = owner();
    expect((await refreshSubscription(call("http://localhost/api/account/subscription/refresh", token))).status).toBe(503);
  });
});

describe("downgrades and language changes", () => {
  it("show guests only the plan's languages, and count each language added", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    const { userId, token } = owner();
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    expect(restaurant.guestLanguages).toHaveLength(31);

    const downgraded = await mockSubscription(call("http://localhost/api/account/subscription/mock", token, "POST", { plan: "languages_10" }));
    expect(await downgraded.json()).toMatchObject({ access: { status: "active", guestLanguageLimit: 10 } });
    expect((await getGuestRestaurant(restaurant.id))?.restaurant.guestLanguages).toEqual(restaurant.guestLanguages.slice(0, 10));
    // The owner's full list stays, for when they upgrade again or pick which to keep.
    await expect(getRestaurantForMember(userId, restaurant.id)).resolves.toMatchObject({ guestLanguages: restaurant.guestLanguages });

    const params = { params: Promise.resolve({ restaurantId: restaurant.id }) };
    const kept = await patchRestaurant(call("http://localhost/api", token, "PATCH", { guestLanguages: ["en", "de", "fr"] }), params);
    expect(kept.status).toBe(200);
    expect((await patchRestaurant(call("http://localhost/api", token, "PATCH", { guestLanguages: ["en", "de", "fr", "it", "pt"] }), params)).status).toBe(200);
    const third = await patchRestaurant(call("http://localhost/api", token, "PATCH", { guestLanguages: ["en", "de", "fr", "it", "pt", "ja"] }), params);
    expect(third.status).toBe(429);
    expect(await third.json()).toMatchObject({ code: "language_change_limit_reached", limit: 2, remaining: 0 });
    // Removing is free.
    expect((await patchRestaurant(call("http://localhost/api", token, "PATCH", { guestLanguages: ["en"] }), params)).status).toBe(200);
    await expect(getAccountUsage(userId, await getAccountAccess(userId))).resolves.toMatchObject({ languageChangesUsed: 2 });
  });

  it("refuses mock subscriptions in production", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    vi.stubEnv("NODE_ENV", "production");
    const { token } = owner();
    expect((await mockSubscription(call("http://localhost/api/account/subscription/mock", token, "POST", { plan: "languages_all" }))).status).toBe(404);
  });
});

describe("lapsed restaurants", () => {
  it("are deleted 60 days after the trial or subscription ends", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    const { userId } = owner();
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    const run = async () => (await (await cleanup(call("http://localhost/api/cron/cleanup", "cron-secret", "GET"))).json()) as { removed: { lapsedRestaurants: number } };

    vi.setSystemTime(start + 85 * day);
    await run();
    await expect(getRestaurantForMember(userId, restaurant.id)).resolves.not.toBeNull();
    vi.setSystemTime(start + 91 * day);
    expect((await run()).removed.lapsedRestaurants).toBeGreaterThanOrEqual(1);
    await expect(getRestaurantForMember(userId, restaurant.id)).resolves.toBeNull();
  });
});
