import { getRequestId, logError, logEvent } from "@/lib/observability";
import { forgetOAuthAttempt, oauthCallbackUrl, readOAuthAttempt } from "@/lib/web-oauth";
import { signedInRedirect, signInProblemRedirect } from "@/lib/web-sign-in";
import { siteUrl } from "@/services/email";
import { saveUserProfile } from "@/services/user-profile-store";
import { verifyGoogleSignIn } from "@/services/web-oauth-providers";

export const runtime = "nodejs";

/**
 * Google sends the browser back here with `code` and `state`. Signs in the same account as the apps'
 * Google sign-in (`google-<sub>`), then goes to the owner pages.
 */
export async function GET(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  const url = new URL(request.url);
  const attempt = readOAuthAttempt(request, "google", url.searchParams.get("state"));
  const code = url.searchParams.get("code");
  const fail = (code: string) => {
    const response = signInProblemRedirect(request, code);
    forgetOAuthAttempt(request, response, "google");
    return response;
  };
  // Cancelled at Google, or an answer that doesn't belong to a sign-in this browser started.
  if (!attempt || !code || code.length > 2048) return fail(url.searchParams.get("error") === "access_denied" ? "cancelled" : "provider_rejected");
  try {
    const account = await verifyGoogleSignIn({ code, verifier: attempt.verifier, nonce: attempt.nonce, redirectUri: oauthCallbackUrl(siteUrl(request), "google") });
    if (!account) return fail("provider_rejected");
    const userId = `google-${account.subject}`;
    const displayName = account.name && account.name.trim().length >= 2 ? account.name : (account.email ?? "").split("@")[0] || "Google user";
    await saveUserProfile(userId, displayName);
    logEvent("web_sign_in", { provider: "google", requestId });
    const response = await signedInRedirect(request, userId);
    forgetOAuthAttempt(request, response, "google");
    return response;
  } catch (error) {
    logError("web_auth_failure", error, { provider: "google", requestId });
    return fail("provider_rejected");
  }
}
