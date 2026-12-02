import { describe, expect, it } from "vitest";
import type { SharedMenu, SharedMenuItem } from "@roamenu/contracts";
import { groupMenuItems, isPlausibleShareId, pageLanguage, preferredLocale, textDirection } from "../src/lib/shared-menu-view";

function item(id: string, section: number | null): SharedMenuItem {
  return { id, number: null, priceMinor: null, originalName: id, translatedName: id, pronunciation: null, description: "", allergens: [], section };
}

describe("groupMenuItems", () => {
  it("groups dishes by heading, skipping empty headings, with unknown sections last", () => {
    const menu: SharedMenu = {
      sourceLanguage: "Italian",
      currency: "EUR",
      sections: ["Starters", "Pasta", "Desserts"],
      items: [item("a", 1), item("b", 0), item("c", null), item("d", 1), item("e", 9)],
    };
    expect(groupMenuItems(menu)).toEqual([
      { heading: "Starters", items: [menu.items[1]] },
      { heading: "Pasta", items: [menu.items[0], menu.items[3]] },
      { heading: "Other dishes", items: [menu.items[2], menu.items[4]] },
    ]);
  });

  it("shows a menu without headings as one untitled list", () => {
    const menu: SharedMenu = { sourceLanguage: "Italian", currency: null, sections: [], items: [item("a", null), item("b", 0)] };
    expect(groupMenuItems(menu)).toEqual([{ heading: null, items: menu.items }]);
  });
});

describe("preferredLocale", () => {
  it("takes the first valid language tag", () => {
    expect(preferredLocale("de-DE,de;q=0.9,en;q=0.8")).toBe("de-DE");
    expect(preferredLocale("*, not a tag!, ja")).toBe("ja");
    expect(preferredLocale(null)).toBe("en");
  });
});

describe("pageLanguage", () => {
  it("uses the first language the app supports, otherwise English", () => {
    expect(pageLanguage("es-ES,es;q=0.9,en;q=0.8")).toBe("es");
    expect(pageLanguage("eu-ES,ca;q=0.9")).toBe("ca");
    expect(pageLanguage("zh-TW")).toBe("zh-CN");
    expect(pageLanguage("xx, *")).toBe("en");
    expect(pageLanguage(null)).toBe("en");
    expect(pageLanguage("ar-AE,ar;q=0.9")).toBe("ar");
    expect(textDirection("ar")).toBe("rtl");
    expect(textDirection("es")).toBe("ltr");
  });

  it("names the group of dishes without a heading in the page language", () => {
    const menu: SharedMenu = { sourceLanguage: "Italian", currency: null, sections: ["Pasta"], items: [item("a", 0), item("b", null)] };
    expect(groupMenuItems(menu, "Otros platos")[1].heading).toBe("Otros platos");
  });
});

describe("isPlausibleShareId", () => {
  it("accepts UUIDs only", () => {
    expect(isPlausibleShareId("7f1c1f4e-8d2a-4a1b-9a63-2f0f3c9e5b11")).toBe(true);
    expect(isPlausibleShareId("../etc")).toBe(false);
    expect(isPlausibleShareId("x".repeat(500))).toBe(false);
  });
});
