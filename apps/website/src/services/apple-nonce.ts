import { createHash, timingSafeEqual } from "node:crypto";

// The app gives Apple the SHA-256 of a random nonce and sends us the raw value. A stolen identity
// token only reveals the hash, so it can't be replayed here without the raw nonce.
export function appleNonceMatches(rawNonce: string, tokenNonce: unknown): boolean {
  if (typeof tokenNonce !== "string") return false;
  const expected = Buffer.from(createHash("sha256").update(rawNonce).digest("hex"));
  const actual = Buffer.from(tokenNonce.toLowerCase());
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
