import { createHash, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Apple's signature check needs Apple's keys online; the route's own logic is what's tested here.
const jwtVerify = vi.hoisted(() => vi.fn());
vi.mock("jose", () => ({ createRemoteJWKSet: () => () => undefined, jwtVerify }));

const { POST: appleLogin } = await import("../src/app/api/mobile-auth/apple/route");

const nonce = "raw-nonce-0123456789";
const hashedNonce = createHash("sha256").update(nonce).digest("hex");

function signIn(body: Record<string, unknown>, ip = "203.0.113.20") {
  return appleLogin(
    new Request("http://localhost/api/mobile-auth/apple", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ identityToken: "token", nonce, ...body }),
    }),
  );
}

describe("Apple sign-in route", () => {
  let sub = "";
  beforeEach(() => {
    sub = `apple-test-${randomUUID()}`;
    jwtVerify.mockReset();
    jwtVerify.mockResolvedValue({ payload: { sub, email: "owner@example.com", nonce: hashedNonce } });
  });

  it("accepts tokens for both the consumer app and Roamenu Biz", async () => {
    const response = await signIn({ displayName: "Nino Beridze" });
    expect(response.status).toBe(200);
    expect(jwtVerify.mock.calls[0]?.[2]).toMatchObject({ audience: ["com.roamenu.app", "com.roamenu.biz"] });
  });

  it("keeps the saved name when Apple sends none on a later sign-in", async () => {
    await signIn({ displayName: "Nino Beridze" });
    const later = await (await signIn({})).json();
    expect(later.profile.displayName).toBe("Nino Beridze");
  });

  it("uses the email's name on a first sign-in without a name", async () => {
    const first = await (await signIn({})).json();
    expect(first.profile.displayName).toBe("owner");
  });
});
