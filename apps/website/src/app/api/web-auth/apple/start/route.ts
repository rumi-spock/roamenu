import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getRequestId, logError } from "@/lib/observability";
import { getClientIdentifier } from "@/lib/request-security";
import { newOAuthAttempt, oauthCallbackUrl, rememberOAuthAttempt } from "@/lib/web-oauth";
import { signInProblemRedirect } from "@/lib/web-sign-in";
import { siteUrl } from "@/services/email";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import { appleWebServicesId } from "@/services/web-oauth-providers";

export const runtime = "nodejs";

/**
 * "Continue with Apple" on the website: sends the browser to Apple with a fresh state and the SHA-256 of
 * a fresh nonce. Apple needs HTTPS and a registered domain, so this works on deployments, not localhost.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await allowRequest(rateLimitRules.webSignInStartClient, getClientIdentifier(request)))) return signInProblemRedirect(request, "rate_limited");
  const servicesId = appleWebServicesId();
  let site: string;
  try {
    if (!servicesId) throw new Error("APPLE_WEB_SERVICES_ID is required for website sign-in with Apple.");
    site = siteUrl(request);
  } catch (error) {
    logError("web_auth_unavailable", error, { provider: "apple", requestId: getRequestId(request) });
    return signInProblemRedirect(request, "provider_unavailable");
  }
  const attempt = newOAuthAttempt();
  const url = new URL("https://appleid.apple.com/auth/authorize");
  url.search = new URLSearchParams({
    client_id: servicesId,
    redirect_uri: oauthCallbackUrl(site, "apple"),
    response_type: "code id_token",
    // Apple sends name and email only with form_post, and only on the first sign-in.
    response_mode: "form_post",
    scope: "name email",
    state: attempt.state,
    nonce: createHash("sha256").update(attempt.nonce).digest("hex"),
  }).toString();
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  rememberOAuthAttempt(request, response, "apple", attempt);
  return response;
}
