import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as cleanup } from "../src/app/api/cron/cleanup/route";
import { GET as health } from "../src/app/api/health/route";
import { latestMigrationVersion, migrations } from "../src/db/migrations";
import { createMenuShare, getMenuShare, type SharedMenu } from "../src/services/menu-share-store";
import { reserveRequest } from "../src/services/rate-limit";

const sharedMenu: SharedMenu = {
  sourceLanguage: "en",
  currency: null,
  sections: [],
  items: [{ id: "item-1", number: null, priceInPence: 500, originalName: "Tea", translatedName: "Tea", pronunciation: null, description: "", allergens: [], section: null }],
};

function cleanupRequest(authorization?: string): Request {
  return new Request("http://localhost/api/cron/cleanup", { headers: authorization ? { Authorization: authorization } : {} });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("migrations", () => {
  it("have unique versions in ascending order", () => {
    const versions = migrations.map((migration) => migration.version);
    expect(new Set(versions).size).toBe(versions.length);
    expect([...versions].sort()).toEqual(versions);
    expect(latestMigrationVersion).toBe(versions.at(-1));
  });
});

describe("clean-up route", () => {
  it("refuses requests without the configured secret", async () => {
    expect((await cleanup(cleanupRequest("Bearer anything"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
    expect((await cleanup(cleanupRequest())).status).toBe(401);
    expect((await cleanup(cleanupRequest("Bearer wrong-secret"))).status).toBe(401);
  });

  it("removes expired shares and stale rate-limit records", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T12:00:00Z"));
    const shareId = await createMenuShare(sharedMenu, `user-${randomUUID()}`);
    await reserveRequest({ namespace: `cleanup-${randomUUID()}`, limit: 5, windowMs: 60_000 }, "user:cleanup");

    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    const response = await cleanup(cleanupRequest("Bearer cron-secret-for-tests"));
    expect(response.status).toBe(200);
    const body = await response.json() as { removed: { menuShares: number; rateLimits: number } };
    expect(body.removed.menuShares).toBeGreaterThanOrEqual(1);
    expect(body.removed.rateLimits).toBeGreaterThanOrEqual(1);
    await expect(getMenuShare(shareId)).resolves.toBeNull();
  });

  it("keeps shares that have not expired", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
    const shareId = await createMenuShare(sharedMenu, `user-${randomUUID()}`);
    expect((await cleanup(cleanupRequest("Bearer cron-secret-for-tests"))).status).toBe(200);
    await expect(getMenuShare(shareId)).resolves.toMatchObject({ sourceLanguage: "en" });
  });
});

describe("health check", () => {
  it("is healthy without a database outside production", async () => {
    const response = await health();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, problems: [] });
  });

  it("reports a missing database in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "a-unique-production-secret-with-more-than-32-characters");
    const response = await health();
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false, problems: ["database_url"] });
  });
});
