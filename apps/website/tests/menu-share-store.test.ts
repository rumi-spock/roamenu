import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMenuShare, getMenuShare, normaliseMenu, type SharedMenu } from "../src/services/menu-share-store";
import { menuPrompt, normaliseMenuPayload } from "../src/services/menu-scanner";

const menu: SharedMenu = {
  sourceLanguage: "en",
  currency: "GBP",
  sections: ["Mains"],
  items: [{
    id: "pasta-1",
    number: "1",
    priceInPence: 1250,
    originalName: "Pasta ai funghi",
    translatedName: "Mushroom pasta",
    pronunciation: "PAH-sta",
    description: "Pasta with mushrooms",
    allergens: ["milk"],
    section: 0,
  }],
};

describe("menu share store", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "";
    process.env.POSTGRES_URL = "";
    delete process.env.MENU_SHARE_TTL_HOURS;
  });

  it("creates and retrieves a shared menu in the local fallback store", async () => {
    const shareId = await createMenuShare(menu);
    expect(shareId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(getMenuShare(shareId)).resolves.toEqual(menu);
  });

  it("normalises menus returned as JSON strings from JSONB storage", () => {
    expect(normaliseMenu(JSON.stringify(menu))).toEqual(menu);
  });

  it("rejects menus without items", () => {
    expect(() => normaliseMenu({ ...menu, items: [] })).toThrow("Invalid menu items.");
  });

  it("returns null for an unknown share ID", async () => {
    await expect(getMenuShare("missing-share")).resolves.toBeNull();
  });

  it("returns null for an expired local share", async () => {
    vi.useFakeTimers();
    try {
      process.env.MENU_SHARE_TTL_HOURS = "0.001";
      const shareId = await createMenuShare(menu);
      vi.advanceTimersByTime(3_601);
      await expect(getMenuShare(shareId)).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("menu scan bounds", () => {
  it("requires the provider to inventory the complete menu", () => {
    const prompt = menuPrompt("en");

    expect(prompt).toContain("count every distinct visible dish");
    expect(prompt).toContain("The number of output items MUST match");
    expect(prompt).toContain("Do not stop after the first section");
  });

  it("converts 0-1000 provider coordinates to normalized bounds", () => {
    const result = normaliseMenuPayload({
      sourceLanguage: "en",
      currency: "GBP",
      sections: [],
      items: [{
        number: null,
        priceInPence: null,
        originalName: "Pasta",
        translatedName: "Pasta",
        pronunciation: null,
        description: "",
        allergens: [],
        section: null,
        bounds: { x: 100, y: 200, width: 300, height: 100 },
      }],
    });

    expect(result.items[0]?.bounds).toEqual({ x: 0.1, y: 0.2, width: 0.3, height: 0.1 });
  });
});