import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError } from "@/lib/observability";
import { authenticateOwner, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getAccountAccess } from "@/services/account-subscription";
import { getAccountUsage } from "@/services/account-usage";
import { isStoreConfigured, syncStoreSubscription } from "@/services/revenuecat";

export const runtime = "nodejs";

/** The app calls this right after a purchase or restore, so the new plan works before the webhook arrives. */
export async function POST(request: Request): Promise<Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  if (!isStoreConfigured()) return apiError(request, 503, "service_unavailable", "Subscriptions are not set up.");
  try {
    await syncStoreSubscription(owner.userId);
  } catch (error: unknown) {
    logError("store_subscription_refresh_failed", error, { requestId: getRequestId(request) });
    return apiError(request, 502, "server_error", "Could not reach the store. Try again.");
  }
  try {
    const access = await getAccountAccess(owner.userId);
    return corsJson(request, { access, usage: await getAccountUsage(owner.userId, access) });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "store_subscription_read_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
