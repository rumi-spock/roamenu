import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reserveAiScan, reserveRequest } from "../src/services/rate-limit";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("request reservations", () => {
  it("denies requests over the limit and frees a slot when a reservation is released", async () => {
    const rule = { namespace: "test-rule", limit: 2, windowMs: 60_000 };
    const identifier = `user:${randomUUID()}`;
    const first = await reserveRequest(rule, identifier);
    const second = await reserveRequest(rule, identifier);
    const third = await reserveRequest(rule, identifier);
    expect([first.allowed, second.allowed, third.allowed]).toEqual([true, true, false]);

    await second.release();
    expect((await reserveRequest(rule, identifier)).allowed).toBe(true);
  });
});

describe("AI scan reservations", () => {
  it("enforces the daily user quota for successful scans", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    const userId = randomUUID();
    expect((await reserveAiScan(userId)).access).toBe("allowed");
    await expect(reserveAiScan(userId)).resolves.toEqual({ access: "rate-limited", limit: "user" });
  });

  it("refunds failed scans but still caps daily attempts", async () => {
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    const userId = randomUUID();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const reservation = await reserveAiScan(userId);
      expect(reservation.access).toBe("allowed");
      if (reservation.access === "allowed") await reservation.release();
    }
    await expect(reserveAiScan(userId)).resolves.toEqual({ access: "rate-limited", limit: "attempts" });
  });

  it("stops all scans at the global daily ceiling and refunds the user's quota", async () => {
    // Move past the window so scans reserved by earlier tests no longer count globally.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60_000);
    vi.stubEnv("MENU_SCAN_DAILY_GLOBAL_REQUESTS", "1");
    vi.stubEnv("MENU_SCAN_DAILY_USER_REQUESTS", "1");
    const first = await reserveAiScan(randomUUID());
    expect(first.access).toBe("allowed");
    const blockedUser = randomUUID();
    await expect(reserveAiScan(blockedUser)).resolves.toEqual({ access: "rate-limited", limit: "global" });

    if (first.access === "allowed") await first.release();
    expect((await reserveAiScan(blockedUser)).access).toBe("allowed");
  });
});
