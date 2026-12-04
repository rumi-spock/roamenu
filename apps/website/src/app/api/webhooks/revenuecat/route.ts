import { NextResponse } from "next/server";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { isRevenueCatWebhookAuthorised, isStoreConfigured, ownUserIds, syncStoreSubscription } from "@/services/revenuecat";

export const runtime = "nodejs";

/**
 * RevenueCat calls this for every subscription event (docs/environment.md: REVENUECAT_WEBHOOK_AUTH).
 * It only says which accounts changed: each is then read back from RevenueCat, so duplicates and events
 * out of order do no harm. Anything but 200 makes RevenueCat retry, for about 80 minutes.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const requestId = getRequestId(request);
  if (!isRevenueCatWebhookAuthorised(request)) {
    return NextResponse.json({ code: "authentication_required", error: "Not authorised." }, { status: 401 });
  }
  let event: Record<string, unknown>;
  try {
    const body = await request.json() as { event?: unknown };
    if (!body.event || typeof body.event !== "object") throw new Error("No event.");
    event = body.event as Record<string, unknown>;
  } catch {
    return NextResponse.json({ code: "invalid_request", error: "Invalid event." }, { status: 400 });
  }
  if (event.type === "TEST") return NextResponse.json({ ok: true });
  if (!isStoreConfigured()) {
    logError("revenuecat_webhook_not_configured", new Error("REVENUECAT_SECRET_API_KEY is not set."), { requestId });
    return NextResponse.json({ code: "service_unavailable", error: "Store not configured." }, { status: 503 });
  }

  // A transfer moves a purchase between accounts, so both sides change.
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const userIds = ownUserIds([
    event.app_user_id,
    event.original_app_user_id,
    ...list(event.aliases),
    ...list(event.transferred_from),
    ...list(event.transferred_to),
  ]);
  try {
    for (const userId of userIds) await syncStoreSubscription(userId);
    logEvent("revenuecat_webhook_processed", { requestId, type: event.type, eventId: event.id, accounts: userIds.length });
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    logError("revenuecat_webhook_failed", error, { requestId, type: event.type, eventId: event.id });
    return NextResponse.json({ code: "server_error", error: "Could not process the event." }, { status: 500 });
  }
}
