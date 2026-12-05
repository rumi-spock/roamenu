import { checkBotId } from "botid/server";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { corsJson } from "@/lib/cors";
import { logError, logEvent } from "@/lib/observability";
import { isTrustedWebRequest } from "@/lib/request-auth";
import { setWebSessionCookie } from "@/lib/web-session-cookie";
import { createWebSession } from "@/services/web-session";

// Shared steps of the /api/web-auth routes, which sign owners in to the website's owner pages.

/** Where owners land after signing in, and where sign-in problems are shown. */
export const ownerHomePath = "/owner";
export const ownerSignInPath = "/owner/sign-in";

/** Whether mock sign-in is on: only in development, and only with ROAMENU_MOCK_AUTH=1 (as for the apps). */
export function isWebMockSignInEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ROAMENU_MOCK_AUTH === "1";
}

/**
 * Refuses requests that don't come from our own pages (see lib/request-auth.ts). Sign-in routes check
 * this too, so another site can't sign a visitor in to an account of its choosing (login CSRF).
 */
export function refuseForeignRequest(request: Request): Response | null {
  return isTrustedWebRequest(request) ? null : apiError(request, 403, "forbidden", "This request isn't allowed from here.");
}

/**
 * Vercel BotID: refuses automated sign-in attempts (credential stuffing, mass sign-ups). The page's
 * script (src/instrumentation-client.ts) adds the proof to protected requests. Outside Vercel
 * production BotID always answers "human". If BotID itself fails, the request goes ahead (the rate
 * limits still apply) rather than locking every owner out; the failure is logged.
 */
export async function refuseBots(request: Request, requestId: string): Promise<Response | null> {
  try {
    const verdict = await checkBotId();
    if (!verdict.isBot) return null;
    logEvent("web_auth_bot_refused", { requestId, path: new URL(request.url).pathname });
    return apiError(request, 403, "bot_detected", "This request looks automated.");
  } catch (error: unknown) {
    logError("web_auth_bot_check_failed", error, { requestId });
    return null;
  }
}

/** A JSON answer that also starts a web session for the user (sets the cookie). */
export async function signedInJson(request: Request, userId: string, body: unknown, status = 200): Promise<NextResponse> {
  const { token } = await createWebSession(userId);
  const response = corsJson(request, body, { status });
  setWebSessionCookie(request, response, token);
  return response;
}

/** A redirect to the owner pages that also starts a web session (Google and Apple callbacks). */
export async function signedInRedirect(request: Request, userId: string): Promise<NextResponse> {
  const { token } = await createWebSession(userId);
  const response = NextResponse.redirect(new URL(ownerHomePath, request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  setWebSessionCookie(request, response, token);
  return response;
}

/** Back to the sign-in page with a problem to show (`?error=<code>`). */
export function signInProblemRedirect(request: Request, code: string): NextResponse {
  const url = new URL(ownerSignInPath, request.url);
  url.searchParams.set("error", code);
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
