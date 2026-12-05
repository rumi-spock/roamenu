import { getRequestId, logError, logEvent } from "@/lib/observability";
import { forgetOAuthAttempt, readOAuthAttempt } from "@/lib/web-oauth";
import { signedInRedirect, signInProblemRedirect } from "@/lib/web-sign-in";
import { getUserProfile, saveUserProfile } from "@/services/user-profile-store";
import { verifyAppleSignIn } from "@/services/web-oauth-providers";

export const runtime = "nodejs";

function nameFromAppleUser(raw: FormDataEntryValue | null): string {
  if (typeof raw !== "string" || raw.length > 2000) return "";
  try {
    const user = JSON.parse(raw) as { name?: { firstName?: unknown; lastName?: unknown } };
    return [user.name?.firstName, user.name?.lastName].filter((part): part is string => typeof part === "string").join(" ").trim();
  } catch {
    return "";
  }
}

/**
 * Apple posts the result here (form_post) with `state`, `id_token` and, on the first sign-in only,
 * `user` (the name). Signs in the same account as the apps' Apple sign-in (`apple-<sub>`).
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);
  const form = await request.formData().catch(() => null);
  const state = form?.get("state");
  const attempt = readOAuthAttempt(request, "apple", typeof state === "string" ? state : null);
  const idToken = form?.get("id_token");
  const fail = (code: string) => {
    const response = signInProblemRedirect(request, code);
    forgetOAuthAttempt(request, response, "apple");
    return response;
  };
  if (!attempt || typeof idToken !== "string" || idToken.length > 8192) {
    return fail(form?.get("error") === "user_cancelled_authorize" ? "cancelled" : "provider_rejected");
  }
  try {
    const account = await verifyAppleSignIn({ idToken, rawNonce: attempt.nonce });
    if (!account) return fail("provider_rejected");
    const userId = `apple-${account.subject}`;
    const given = nameFromAppleUser(form?.get("user") ?? null);
    // Apple sends the name only on the first sign-in, so later sign-ins keep the saved one.
    const displayName = given.length >= 2 && given.length <= 80
      ? given
      : (await getUserProfile(userId))?.displayName || account.email?.split("@")[0] || "Apple user";
    await saveUserProfile(userId, displayName);
    logEvent("web_sign_in", { provider: "apple", requestId });
    const response = await signedInRedirect(request, userId);
    forgetOAuthAttempt(request, response, "apple");
    return response;
  } catch (error) {
    logError("web_auth_failure", error, { provider: "apple", requestId });
    return fail("provider_rejected");
  }
}
