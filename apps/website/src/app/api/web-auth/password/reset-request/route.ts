import { getRequestId, logEvent } from "@/lib/observability";
import { requestPasswordReset } from "@/lib/password-reset-request";
import { refuseBots, refuseForeignRequest } from "@/lib/web-sign-in";

export const runtime = "nodejs";

/** The website's "Forgot password?": the apps' route, behind the web checks and BotID. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("web_auth_request", { provider: "password", action: "reset_request", requestId });
  const refused = refuseForeignRequest(request) ?? (await refuseBots(request, requestId));
  if (refused) return refused;
  return requestPasswordReset(request, requestId);
}
