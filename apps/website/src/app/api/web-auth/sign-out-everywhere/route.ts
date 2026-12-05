import { apiError } from "@/lib/api-error";
import { corsJson } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { authenticateRequest } from "@/lib/request-auth";
import { clearWebSessionCookie } from "@/lib/web-session-cookie";
import { refuseForeignRequest } from "@/lib/web-sign-in";
import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { revokeUserTokens } from "@/services/token-revocation-store";
import { deleteWebSessionsForUser } from "@/services/web-session";

export const runtime = "nodejs";

/**
 * Ends every sign-in of the account: this and other browsers, and the apps on every device. For an owner
 * who thinks someone else has used their account.
 */
export async function POST(request: Request): Promise<Response> {
  const refused = refuseForeignRequest(request);
  if (refused) return refused;
  const user = await authenticateRequest(request);
  if (user === "forbidden" || !user) return apiError(request, 401, "authentication_required", "Sign in first.");
  const revokedAfterSeconds = Math.floor(Date.now() / 1000);
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await getDatabaseClient(databaseUrl).begin(async (transaction) => {
      await revokeUserTokens(user.userId, revokedAfterSeconds, transaction);
      await deleteWebSessionsForUser(user.userId, transaction);
    });
  } else {
    await revokeUserTokens(user.userId, revokedAfterSeconds, null);
    await deleteWebSessionsForUser(user.userId, null);
  }
  logEvent("web_sign_out_everywhere", { requestId: getRequestId(request) });
  const response = corsJson(request, { ok: true });
  clearWebSessionCookie(request, response);
  return response;
}
