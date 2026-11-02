import { createHmac, timingSafeEqual } from "node:crypto";

type MobileTokenPayload = {
  sub: string;
  name?: string | null;
  email?: string | null;
  exp: number;
};

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for mobile authentication.");
  return secret;
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sign(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

export function createMobileAuthToken(user: { id?: string; name?: string | null; email?: string | null }): string {
  const payload: MobileTokenPayload = {
    sub: user.id ?? user.email ?? "authenticated-user",
    name: user.name,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  };
  const encodedPayload = encode(JSON.stringify(payload));
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

export function getMobileTokenFromRequest(request: Request): MobileTokenPayload | null {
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
    return payload.exp > Math.floor(Date.now() / 1000) && typeof payload.sub === "string" ? payload : null;
  } catch {
    return null;
  }
}
