import { NextResponse } from "next/server";
import { getRequestId, logError } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { newOAuthAttempt, oauthCallbackUrl, pkceChallenge, rememberOAuthAttempt } from "@/lib/web-oauth";
import { signInProblemRedirect } from "@/lib/web-sign-in";
import { siteUrl } from "@/services/email";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { googleWebClient } from "@/services/web-oauth-providers";

export const runtime = "nodejs";

/** "Continue with Google" on the website: sends the browser to Google with a fresh state, nonce and PKCE challenge. */
export async function GET(request: Request): Promise<Response> {
  if (!(await allowRequest(rateLimitRules.webSignInStartClient, getClientIdentifier(request)))) return signInProblemRedirect(request, "rate_limited");
  const client = googleWebClient();
  let site: string;
  try {
    if (!client) throw new Error("GOOGLE_WEB_CLIENT_ID and GOOGLE_WEB_CLIENT_SECRET are required for website sign-in with Google.");
    site = siteUrl(request);
  } catch (error) {
    logError("web_auth_unavailable", error, { provider: "google", requestId: getRequestId(request) });
    return signInProblemRedirect(request, "provider_unavailable");
  }
  const attempt = newOAuthAttempt();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: oauthCallbackUrl(site, "google"),
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: pkceChallenge(attempt.verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  rememberOAuthAttempt(request, response, "google", attempt);
  return response;
}
