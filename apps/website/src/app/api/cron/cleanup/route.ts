import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getRequestId, logError, logEvent } from "@/lib/observability";
import { restaurantLimits } from "@roamenu/contracts";
import { lapsedOwners } from "@/services/account-subscription";
import { deleteExpiredMenuShares } from "@/services/menu-share-store";
import { deleteRestaurantsOwnedBy } from "@/services/restaurant-store";
import { tokenLifetimeSeconds } from "@/services/mobile-auth-token";
import { deleteStaleRateLimits } from "@/services/rate-limit";
import { deleteExpiredPasswordResetTokens } from "@/services/password-reset";
import { deleteExpiredTokenRevocations } from "@/services/token-revocation-store";
import { deleteExpiredEmailVerificationTokens } from "@/services/email-verification";
import { deleteOldRestaurantChanges } from "@/services/restaurant-changes";
import { deleteExpiredWebSessions } from "@/services/web-session";

export const runtime = "nodejs";

// Vercel Cron calls this daily (see vercel.json) with `Authorization: Bearer <CRON_SECRET>`.
function isAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!isAuthorised(request)) return NextResponse.json({ code: "authentication_required", error: "Not authorised." }, { status: 401 });
  const requestId = getRequestId(request);
  try {
    const removed = {
      menuShares: await deleteExpiredMenuShares(),
      rateLimits: await deleteStaleRateLimits(),
      tokenRevocations: await deleteExpiredTokenRevocations(tokenLifetimeSeconds),
      passwordResetTokens: await deleteExpiredPasswordResetTokens(),
      emailVerificationTokens: await deleteExpiredEmailVerificationTokens(),
      webSessions: await deleteExpiredWebSessions(),
      restaurantChanges: await deleteOldRestaurantChanges(),
      // Roamenu Biz: restaurants whose trial or subscription ended 60 days ago (offline for the last 30).
      lapsedRestaurants: await deleteRestaurantsOwnedBy(await lapsedOwners(restaurantLimits.deleteAfterDays)),
    };
    logEvent("cleanup_completed", { requestId, ...removed });
    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    logError("cleanup_failed", error, { requestId });
    return NextResponse.json({ code: "server_error", error: "Clean-up failed." }, { status: 500 });
  }
}
