import { createHmac, timingSafeEqual } from "node:crypto";
import { isProductionEnvironment } from "@/services/environment";
import { getTokensRevokedAfter } from "@/services/token-revocation-store";

type MobileTokenPayload = {
  sub: string;
  name?: string | null;
  email?: string | null;
  iat?: number;
  exp: number;
};

export class AuthConfigurationError extends Error {}

export const tokenLifetimeSeconds = 60 * 60 * 24 * 30;
const minimumProductionSecretLength = 32;
const knownPlaceholderSecrets = new Set(["replace-with-a-long-random-secret", "roamenu-local-development-secret-change-me"]);

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new AuthConfigurationError("AUTH_SECRET is required for mobile authentication.");
  if (isProductionEnvironment() && (secret.length < minimumProductionSecretLength || knownPlaceholderSecrets.has(secret))) {
    throw new AuthConfigurationError(`AUTH_SECRET must be a unique random value of at least ${minimumProductionSecretLength} characters in production.`);
  }
  return secret;
}

export function isAuthSecretConfigured(): boolean {
  try {
    getSecret();
    return true;
  } catch {
    return false;
  }
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sign(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

export function createMobileAuthToken(user: { id: string; name?: string | null; email?: string | null }): string {
  if (!user.id) throw new Error("A user ID is required to create a mobile token.");
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload: MobileTokenPayload = {
    sub: user.id,
    name: user.name,
    email: user.email,
    iat: issuedAt,
    exp: issuedAt + tokenLifetimeSeconds,
  };
  const encodedPayload = encode(JSON.stringify(payload));
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

function getMobileTokenFromRequest(request: Request): MobileTokenPayload | null {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (!token) return null;
  const [encodedPayload, encodedSignature] = token.split(".");
  if (!encodedPayload || !encodedSignature) return null;
  const expectedSignature = sign(encodedPayload);
  const actual = Buffer.from(encodedSignature);
  const expected = Buffer.from(expectedSignature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as MobileTokenPayload;
    return typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000) && typeof payload.sub === "string" && payload.sub.length > 0 ? payload : null;
  } catch {
    return null;
  }
}

// Tokens issued at or before an account's revocation time are rejected; legacy tokens without iat count as revoked.
export async function authenticateMobileRequest(request: Request): Promise<MobileTokenPayload | null> {
  const payload = getMobileTokenFromRequest(request);
  if (!payload) return null;
  const revokedAfter = await getTokensRevokedAfter(payload.sub);
  if (revokedAfter !== null && (typeof payload.iat !== "number" || payload.iat <= revokedAfter)) return null;
  return payload;
}
