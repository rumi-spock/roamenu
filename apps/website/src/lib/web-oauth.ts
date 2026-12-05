import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";

// Google and Apple sign-in on the website, as redirects handled on the server (no third-party scripts
// on our pages). The start route remembers a random `state`, `nonce` and (Google) PKCE verifier in a
// short-lived HttpOnly cookie; the callback only accepts an answer whose state matches that cookie, so a
// sign-in can't be started by one browser and finished in another (login CSRF), and the ID token must
// carry our nonce, so a token issued for another sign-in can't be replayed.

export type OAuthProvider = "google" | "apple";
export type OAuthAttempt = { state: string; nonce: string; verifier: string };

/** Long enough to choose an account and enter a password; short enough to be useless later. */
const attemptLifetimeSeconds = 10 * 60;

function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

function cookieName(request: Request, provider: OAuthProvider): string {
  return `${isHttps(request) ? "__Host-" : ""}roamenu_oauth_${provider}`;
}

export function newOAuthAttempt(): OAuthAttempt {
  const random = () => randomBytes(32).toString("base64url");
  return { state: random(), nonce: random(), verifier: random() };
}

/** The PKCE challenge Google gets for our verifier (S256). */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Remembers the attempt. Apple answers with a POST from appleid.apple.com, a cross-site request that only
 * carries SameSite=None cookies; Google answers with a top-level redirect, which carries Lax ones.
 */
export function rememberOAuthAttempt(request: Request, response: NextResponse, provider: OAuthProvider, attempt: OAuthAttempt): void {
  response.cookies.set({
    name: cookieName(request, provider),
    value: Buffer.from(JSON.stringify(attempt)).toString("base64url"),
    httpOnly: true,
    secure: isHttps(request),
    sameSite: provider === "apple" && isHttps(request) ? "none" : "lax",
    path: "/",
    maxAge: attemptLifetimeSeconds,
  });
}

export function forgetOAuthAttempt(request: Request, response: NextResponse, provider: OAuthProvider): void {
  response.cookies.set({ name: cookieName(request, provider), value: "", httpOnly: true, secure: isHttps(request), path: "/", maxAge: 0 });
}

/** The attempt whose state matches `state`, or null (missing, expired, or another sign-in's answer). */
export function readOAuthAttempt(request: Request, provider: OAuthProvider, state: string | null): OAuthAttempt | null {
  if (!state) return null;
  const name = cookieName(request, provider);
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  if (!raw) return null;
  try {
    const attempt = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<OAuthAttempt>;
    if (typeof attempt.state !== "string" || typeof attempt.nonce !== "string" || typeof attempt.verifier !== "string") return null;
    const expected = Buffer.from(attempt.state);
    const actual = Buffer.from(state);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    return { state: attempt.state, nonce: attempt.nonce, verifier: attempt.verifier };
  } catch {
    return null;
  }
}

/** Our callback address for a provider. It must be registered with the provider exactly as written. */
export function oauthCallbackUrl(site: string, provider: OAuthProvider): string {
  return `${site}/api/web-auth/${provider}/callback`;
}
