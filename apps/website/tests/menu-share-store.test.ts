import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMenuShare, getMenuShare, InvalidMenuError, normaliseMenu, type SharedMenu } from "../src/services/menu-share-store";
import { menuPrompt, menuResponseJsonSchema, normaliseMenuPayload } from "../src/services/menu-scanner";

const menu: SharedMenu = {
  sourceLanguage: "en",
  currency: "GBP",
  sections: ["Mains"],
  items: [{
    id: "pasta-1",
    number: "1",
    priceMinor: 1250,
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
    const shareId = await createMenuShare(menu, "user-1");
    expect(shareId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(getMenuShare(shareId)).resolves.toEqual(menu);
  });

  it("normalises menus returned as JSON strings from JSONB storage", () => {
    expect(normaliseMenu(JSON.stringify(menu))).toEqual(menu);
  });

  it("rejects menus without items", () => {
    expect(() => normaliseMenu({ ...menu, items: [] })).toThrow(InvalidMenuError);
    expect(() => normaliseMenu({ ...menu, items: [] })).toThrow("Invalid menu items.");
  });

  it("caps long text without splitting characters and treats blank optional fields as missing", () => {
    const [item] = menu.items;
    const result = normaliseMenu({
      ...menu,
      sections: ["🍝".repeat(200)],
      items: [{ ...item, description: "x".repeat(5_000), pronunciation: "  ", number: "", priceMinor: -5 }],
    });

    expect(Array.from(result.sections[0] ?? "")).toHaveLength(120);
    expect(result.items[0]?.description).toHaveLength(2_000);
    expect(result.items[0]?.pronunciation).toBeNull();
    expect(result.items[0]?.number).toBeNull();
    expect(result.items[0]?.priceMinor).toBeNull();
  });

  it("reads the price under its old name from older app builds", () => {
    const legacyItem: Record<string, unknown> = { ...menu.items[0], priceInPence: 1290 };
    delete legacyItem.priceMinor;
    const result = normaliseMenu({ ...menu, items: [legacyItem] });
    expect(result.items[0]?.priceMinor).toBe(1290);
    expect(result.items[0]).not.toHaveProperty("priceInPence");
  });

  it("returns null for an unknown share ID", async () => {
    await expect(getMenuShare("missing-share")).resolves.toBeNull();
  });

  it("returns null for an expired local share", async () => {
    vi.useFakeTimers();
    try {
      process.env.MENU_SHARE_TTL_HOURS = "0.001";
      const shareId = await createMenuShare(menu, "user-1");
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
    expect(prompt).toContain("If currencyEvidence is null, currency MUST be null");
    expect(prompt).toContain("Never infer currency");
    expect(prompt).toContain("A numeric amount by itself is not currency evidence");
    expect(prompt).toContain('"12.50" or "12,50" with no currency mark or code, return currency: null');
    expect(prompt).toContain("Never default to USD");
    expect(prompt).toContain("₩8,000 must be 8000, not 800000");
    expect(prompt).toContain("For GBP, EUR, and USD, convert 12.50 to 1250");
    expect(prompt).toContain("Preserve every visible menu item number exactly");
    expect(prompt).toContain("Do not invent, translate, renumber, or drop an item number");
  });

  it("asks the provider for original and translated section headings", () => {
    expect(menuPrompt("en")).toContain("translatedName to that heading written in English");
    expect(menuPrompt("en")).toContain("Never copy such a price onto the individual dishes");
    expect(menuPrompt("ru")).toContain("pronunciation is a simple guide to saying originalName aloud, written for a Russian reader");
    expect(menuResponseJsonSchema().properties.sections.items.required).toEqual(["originalName", "translatedName"]);
  });

  it("asks for printed descriptions to be translated, keeping only originalName in the menu's language", () => {
    expect(menuPrompt("en")).toContain("DESCRIPTION RULE: description MUST be written entirely in English");
    expect(menuPrompt("es")).toContain("translate every part of it into Spanish");
    expect(menuPrompt("en")).toContain("originalName is the only field that keeps the menu's original language");
  });

  it("returns translated section headings", () => {
    const result = normaliseMenuPayload({
      sourceLanguage: "ja",
      sections: [{ originalName: "前菜", translatedName: "Starters" }, { originalName: "飲み物", translatedName: "" }, "Desserts"],
      items: [],
    });

    expect(result.sections).toEqual(["Starters", "飲み物", "Desserts"]);
  });

  it("marks set menus, which hold the price for their dishes", () => {
    expect(menuResponseJsonSchema().properties.items.items.required).toContain("isSetMenu");
    expect(menuResponseJsonSchema().properties.items.items.required).toContain("hasPhoto");
    const result = normaliseMenuPayload({
      items: [
        { originalName: "Menu du jour", translatedName: "Set lunch", priceMinor: 3200, isSetMenu: true, section: 0 },
        { originalName: "Soupe", translatedName: "Soup", priceMinor: null, isSetMenu: false, hasPhoto: true, section: 0 },
      ],
    });
    expect(result.items[0].isSetMenu).toBe(true);
    expect(result.items[1]).not.toHaveProperty("isSetMenu");
    expect(result.items[1].hasPhoto).toBe(true);
    expect(result.items[0]).not.toHaveProperty("hasPhoto");
    const shared = normaliseMenu({ ...menu, items: [{ ...menu.items[0], isSetMenu: true }, { ...menu.items[0], id: "2", isSetMenu: "yes" }] });
    expect(shared.items[0].isSetMenu).toBe(true);
    expect(shared.items[1]).not.toHaveProperty("isSetMenu");
  });

  it("asks for a photo search phrase and keeps it in shares", () => {
    expect(menuResponseJsonSchema().properties.items.items.required).toContain("photoQuery");
    expect(menuPrompt("en")).toContain("PHOTO SEARCH RULE");
    // Options printed under a dish (toppings, sizes) carry the dish's name, so their photo search finds the dish.
    expect(menuPrompt("en")).toContain("DISH OPTIONS RULE");
    expect(menuPrompt("en")).toContain("the phrase must contain the dish's name");
    const result = normaliseMenuPayload({
      items: [
        { originalName: "Diavola", translatedName: "Diavola", photoQuery: " pizza diavola salame ", section: 0 },
        { originalName: "Regina", translatedName: "Regina", photoQuery: "", section: 0 },
      ],
    });
    expect(result.items[0].photoQuery).toBe("pizza diavola salame");
    expect(result.items[1]).not.toHaveProperty("photoQuery");
    const shared = normaliseMenu({ ...menu, items: [{ ...menu.items[0], photoQuery: "x".repeat(500) }, { ...menu.items[0], id: "2", photoQuery: 3 }] });
    expect(shared.items[0].photoQuery).toHaveLength(120);
    expect(shared.items[1]).not.toHaveProperty("photoQuery");
  });

  it("asks for tags from the fixed list and writes allergen names from them", () => {
    expect(menuResponseJsonSchema().properties.items.items.required).toContain("tags");
    expect(menuResponseJsonSchema().properties.items.items.required).not.toContain("allergens");
    expect(menuPrompt("en")).toContain("crustaceans (prawns, shrimp");
    const result = normaliseMenuPayload({
      items: [
        { originalName: "Lubina", translatedName: "Lubina a la sal", tags: ["fish", "fish", "garlic"], allergens: ["ajo"] },
        { originalName: "Jamón", translatedName: "Jamón", tags: ["meat", "pork"] },
        { originalName: "Agua", translatedName: "Agua" },
      ],
    }, "es");
    expect(result.items.map((item) => item.tags)).toEqual([["fish"], ["meat", "pork"], []]);
    expect(result.items.map((item) => item.allergens)).toEqual([["Pescado"], ["Cerdo"], []]);
  });

  it("keeps known tags on shared menus, and accepts menus shared before tags", () => {
    const shared = normaliseMenu({ ...menu, items: [{ ...menu.items[0], tags: ["dairy", "nonsense"] }, { ...menu.items[0], id: "2" }] });
    expect(shared.items[0].tags).toEqual(["dairy"]);
    expect(shared.items[1]).not.toHaveProperty("tags");
  });

  it("accepts the old price field name from the AI provider", () => {
    const result = normaliseMenuPayload({ items: [{ originalName: "Sopa", translatedName: "Soup", priceInPence: 450 }] });
    expect(result.items[0]?.priceMinor).toBe(450);
  });

  it("converts 0-1000 provider coordinates to normalized bounds", () => {
    const result = normaliseMenuPayload({
      sourceLanguage: "en",
      currency: "GBP",
      sections: [],
      items: [{
        number: null,
        priceMinor: null,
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

  it("does not trust an inferred currency without visible evidence", () => {
    const result = normaliseMenuPayload({
      sourceLanguage: "en",
      currency: "USD",
      currencyEvidence: null,
      sections: [],
      items: [{ originalName: "Pasta", translatedName: "Pasta", priceMinor: 1250 }],
    });

    expect(result.currency).toBeNull();
    expect(result.currencyEvidence).toBeNull();
  });

  it("keeps a currency when the provider supplies visible evidence", () => {
    const result = normaliseMenuPayload({
      sourceLanguage: "en",
      currency: "GBP",
      currencyEvidence: "£",
      sections: [],
      items: [{ originalName: "Pasta", translatedName: "Pasta", priceMinor: 1250 }],
    });

    expect(result.currency).toBe("GBP");
    expect(result.currencyEvidence).toBe("£");
  });
});