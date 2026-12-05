import { corsJson } from "@/lib/cors";
import { clearWebSessionCookie, readWebSessionToken } from "@/lib/web-session-cookie";
import { refuseForeignRequest } from "@/lib/web-sign-in";
import { deleteWebSession } from "@/services/web-session";

export const runtime = "nodejs";

/** Ends this browser's session. */
export async function POST(request: Request): Promise<Response> {
  const refused = refuseForeignRequest(request);
  if (refused) return refused;
  const token = readWebSessionToken(request);
  if (token) await deleteWebSession(token);
  const response = corsJson(request, { ok: true });
  clearWebSessionCookie(request, response);
  return response;
}
