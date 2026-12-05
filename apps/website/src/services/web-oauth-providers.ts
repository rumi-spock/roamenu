import { createRemoteJWKSet, jwtVerify } from "jose";
import { appleNonceMatches } from "@/services/apple-nonce";

// Talking to Google and Apple for website sign-in (lib/web-oauth.ts has the browser side). Each function
// returns the verified account, or null when the provider's answer can't be trusted.

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const providerTimeoutMs = 10_000;

export type ProviderAccount = { subject: string; email: string | null; name: string | null };

/** Google's OAuth client for the website (a "Web application" client with our callback registered). */
export function googleWebClient(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_WEB_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_WEB_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Apple's Services ID for the website (Sign in with Apple for the web, with our callback registered). */
export function appleWebServicesId(): string | null {
  return process.env.APPLE_WEB_SERVICES_ID?.trim() || null;
}

/**
 * Exchanges Google's authorization code (with our PKCE verifier) for an ID token and verifies it: signed
 * by Google, issued to our web client, carrying our nonce, for a verified email.
 */
export async function verifyGoogleSignIn(input: { code: string; verifier: string; nonce: string; redirectUri: string }): Promise<ProviderAccount | null> {
  const client = googleWebClient();
  if (!client) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
      code_verifier: input.verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(providerTimeoutMs),
  });
  if (!response.ok) return null;
  const tokens = (await response.json()) as { id_token?: unknown };
  if (typeof tokens.id_token !== "string") return null;
  const { payload } = await jwtVerify(tokens.id_token, googleKeys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: client.clientId,
  });
  if (payload.nonce !== input.nonce || payload.email_verified !== true) return null;
  if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
  return { subject: payload.sub, email: payload.email, name: typeof payload.name === "string" ? payload.name : null };
}

/**
 * Verifies the ID token Apple posts to our callback: signed by Apple, issued to our Services ID, carrying
 * the SHA-256 of our nonce (as the apps do). Apple uses the same `sub` for the apps and the website.
 */
export async function verifyAppleSignIn(input: { idToken: string; rawNonce: string }): Promise<ProviderAccount | null> {
  const servicesId = appleWebServicesId();
  if (!servicesId) return null;
  const { payload } = await jwtVerify(input.idToken, appleKeys, { issuer: "https://appleid.apple.com", audience: servicesId });
  if (!appleNonceMatches(input.rawNonce, payload.nonce) || typeof payload.sub !== "string") return null;
  return { subject: payload.sub, email: typeof payload.email === "string" ? payload.email : null, name: null };
}
