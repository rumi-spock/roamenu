import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { authenticateOwner, readJsonBody } from "@/lib/restaurant-request";
import { applyStoreSubscription, getAccountAccess, isPlanId } from "@/services/account-subscription";
import { getAccountUsage } from "@/services/account-usage";

/**
 * Development only, like mock sign-in: gives the caller a month of a plan without a store, so the plans
 * can be tried locally. Body: `{ plan }`, or `{ plan: null }` to end it now. Refused in production.
 */
export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV === "production" || process.env.ROAMENU_MOCK_AUTH !== "1") {
    return apiError(request, 404, "not_found", "Mock subscriptions are disabled.");
  }
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const plan = (parsed.body as { plan?: unknown } | null)?.plan;
  if (plan !== null && !isPlanId(plan)) return apiError(request, 400, "invalid_request", "Unknown plan.");
  const now = Date.now();
  await applyStoreSubscription(owner.userId, {
    plan: plan ?? "languages_10",
    activeUntil: plan === null ? now - 1000 : now + 30 * 24 * 60 * 60 * 1000,
    periodStartedAt: now,
    store: "mock",
    storeReference: null,
  });
  const access = await getAccountAccess(owner.userId);
  return corsJson(request, { access, usage: await getAccountUsage(owner.userId, access) });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
