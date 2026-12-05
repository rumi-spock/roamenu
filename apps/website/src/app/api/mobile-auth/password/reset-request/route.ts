import { corsOptions } from "@/lib/cors";
import { getRequestId, logEvent } from "@/lib/observability";
import { requestPasswordReset } from "@/lib/password-reset-request";

export const runtime = "nodejs";

/** Emails a password reset link; see lib/password-reset-request.ts. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  logEvent("mobile_auth_request", { provider: "password", action: "reset_request", requestId });
  return requestPasswordReset(request, requestId);
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
