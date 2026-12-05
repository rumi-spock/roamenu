import { readWebSessionToken } from "@/lib/web-session-cookie";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { getWebSession } from "@/services/web-session";

// Who is calling: the apps send their bearer token; the website's owner pages send the session cookie.
//
// A cookie is attached by the browser to any request for this site, including ones another website
// makes it send, so a cookie only counts on requests that prove they come from our own pages (CSRF):
// - the `X-Roamenu-Client: web` header: other sites can't add custom headers to a request without the
//   browser asking us first (CORS preflight), and we never allow credentials for other origins;
// - `Sec-Fetch-Site`, when the browser sends it, must be `same-origin`;
// - `Origin`, when the browser sends it, must be this site.
// A request with an Authorization header is judged by that header alone, never by a cookie.

export const webClientHeader = "x-roamenu-client";

export type RequestClient = "app" | "web";
export type AuthenticatedRequest = { userId: string; client: RequestClient };

function allowedOrigins(request: Request): Set<string> {
  const origins = new Set([new URL(request.url).origin]);
  const configured = process.env.ROAMENU_SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) origins.add(configured);
  return origins;
}

/** Whether a request comes from the website's own pages (see above). Required before trusting a cookie. */
export function isTrustedWebRequest(request: Request): boolean {
  if (request.headers.get(webClientHeader) !== "web") return false;
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins(request).has(origin)) return false;
  return true;
}

/**
 * The signed-in user, or null. "forbidden" when a cookie came with a request that didn't prove it is
 * from our pages: the caller answers 403 rather than 401, so the page doesn't think it was signed out.
 */
export async function authenticateRequest(request: Request): Promise<AuthenticatedRequest | null | "forbidden"> {
  if (request.headers.has("authorization")) {
    const payload = await authenticateMobileRequest(request);
    return payload ? { userId: payload.sub, client: "app" } : null;
  }
  const token = readWebSessionToken(request);
  if (!token) return null;
  if (!isTrustedWebRequest(request)) return "forbidden";
  const session = await getWebSession(token);
  return session ? { userId: session.userId, client: "web" } : null;
}
