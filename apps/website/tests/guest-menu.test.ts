import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuestRestaurant, PublishedMenu } from "@roamenu/contracts";
import { POST as publishRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/publish/route";
import { PUT as putDraftRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/draft/route";
import { POST as createMenuRoute } from "../src/app/api/restaurants/[restaurantId]/menus/route";
import { POST as createRestaurantRoute } from "../src/app/api/restaurants/route";
import {
  chooseGuestLanguage,
  guestMenuHref,
  isPlausibleRestaurantId,
  offeredLanguages,
  requestedLanguage,
  viewPublishedMenu,
} from "../src/lib/guest-menu-view";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { getGuestRestaurant } from "../src/services/restaurant-store";

const day = 24 * 60 * 60 * 1000;
const restaurant: GuestRestaurant["restaurant"] = {
  id: "abcdefgh23",
  name: "Casa Verde",
  slug: "casa-verde",
  sourceLanguage: "es",
  currency: "EUR",
  guestLanguages: ["en", "de", "ar", "zh-CN"],
};

const menu: PublishedMenu = {
  id: "menu234567",
  name: "Carta",
  publishedAt: "2026-12-03T10:00:00.000Z",
  sections: [
    { id: "s1", name: "Entrantes" },
    { id: "s2", name: "Postres" },
  ],
  items: [
    { id: "i0", sectionId: null, number: null, priceMinor: 250, name: "Pan", description: "", tags: ["gluten"] },
    { id: "i1", sectionId: "s1", number: "1", priceMinor: 1250, name: "Pulpo a la gallega", description: "Con pimentón", tags: ["molluscs"] },
    { id: "i2", sectionId: "s1", number: "2", priceMinor: 900, name: "Croquetas", description: "Caseras", tags: [] },
  ],
  translations: {
    en: {
      menuName: "Menu",
      entries: {
        s1: { name: "Starters", description: "", pronunciation: null },
        i0: { name: "Bread", description: "", pronunciation: "pan" },
        i1: { name: "Galician-style octopus", description: "With paprika", pronunciation: "POOL-poh" },
        i2: { name: "Croquettes", description: "", pronunciation: null },
      },
    },
    de: { menuName: null, entries: { i1: { name: "Oktopus nach galicischer Art", description: "Mit Paprika", pronunciation: null } } },
  },
};

describe("guest language", () => {
  it("prefers the chosen language, then the remembered one, then the browser's, then English", () => {
    expect(chooseGuestLanguage(restaurant, { requested: "de", cookie: "en", acceptLanguage: "ar" })).toBe("de");
    expect(chooseGuestLanguage(restaurant, { requested: "fr", cookie: "en", acceptLanguage: "de" })).toBe("en");
    expect(chooseGuestLanguage(restaurant, { acceptLanguage: "fr-FR,fr;q=0.9,de;q=0.8" })).toBe("de");
    expect(chooseGuestLanguage(restaurant, { acceptLanguage: "zh-Hans-CN,zh;q=0.9" })).toBe("zh-CN");
    expect(chooseGuestLanguage(restaurant, { acceptLanguage: "fr-FR" })).toBe("en");
  });

  it("falls back to the restaurant's own language when it offers no English", () => {
    const spanishOnly = { ...restaurant, guestLanguages: ["de" as const] };
    expect(chooseGuestLanguage(spanishOnly, { acceptLanguage: "fr" })).toBe("es");
    expect(chooseGuestLanguage(spanishOnly, { acceptLanguage: "es-MX" })).toBe("es");
  });

  it("offers the restaurant's own language first, and accepts only those", () => {
    expect(offeredLanguages(restaurant)).toEqual(["es", "en", "de", "ar", "zh-CN"]);
    expect(requestedLanguage(restaurant, "DE")).toBe("de");
    expect(requestedLanguage(restaurant, "fr")).toBeNull();
  });

  it("builds readable addresses and rejects impossible IDs", () => {
    expect(guestMenuHref(restaurant, { language: "de", menuId: "m1" })).toBe("/r/abcdefgh23/casa-verde?menu=m1&lang=de");
    expect(guestMenuHref(restaurant, {})).toBe("/r/abcdefgh23/casa-verde");
    expect(isPlausibleRestaurantId("abcdefgh23")).toBe(true);
    expect(isPlausibleRestaurantId("abcdefgh2l")).toBe(false);
    expect(isPlausibleRestaurantId("../../etc")).toBe(false);
  });
});

describe("published menu view", () => {
  it("shows the menu as written in the restaurant's own language", () => {
    const view = viewPublishedMenu(menu, "es", "es");
    expect(view.name).toBe("Carta");
    expect(view.hasUntranslated).toBe(false);
    expect(view.groups.map((group) => group.heading)).toEqual([null, "Entrantes"]);
    expect(view.groups[1]?.dishes[0]).toMatchObject({ name: "Pulpo a la gallega", originalName: null, pronunciation: null });
  });

  it("translates names, headings and descriptions, keeping the original name to point at", () => {
    const view = viewPublishedMenu(menu, "en", "es");
    expect(view.name).toBe("Menu");
    expect(view.hasUntranslated).toBe(false);
    expect(view.groups.map((group) => group.heading)).toEqual([null, "Starters"]);
    expect(view.groups[1]?.dishes[0]).toMatchObject({ name: "Galician-style octopus", originalName: "Pulpo a la gallega", description: "With paprika", pronunciation: "POOL-poh" });
    // An empty translated description keeps the original one.
    expect(view.groups[1]?.dishes[1]).toMatchObject({ name: "Croquettes", description: "Caseras" });
    expect(view.hasTags).toBe(true);
  });

  it("shows untranslated dishes as written and says so", () => {
    const german = viewPublishedMenu(menu, "de", "es");
    expect(german.hasUntranslated).toBe(true);
    expect(german.name).toBe("Carta");
    expect(german.groups[1]?.dishes.map((dish) => dish.name)).toEqual(["Oktopus nach galicischer Art", "Croquetas"]);
    expect(viewPublishedMenu(menu, "ar", "es").groups[0]?.dishes[0]).toMatchObject({ name: "Pan", originalName: null });
  });
});

describe("publishing", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function call(token: string, method: string, body?: unknown): Request {
    return new Request("http://localhost/api/restaurants", {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  async function setUp(): Promise<{ userId: string; token: string; restaurantId: string; menuId: string }> {
    const userId = `google-${randomUUID()}`;
    const token = createMobileAuthToken({ id: userId });
    const created = await createRestaurantRoute(call(token, "POST", { name: "Casa Verde", sourceLanguage: "es", currency: "EUR" }));
    const restaurantId = ((await created.json()) as { restaurant: { id: string } }).restaurant.id;
    const menu = await createMenuRoute(call(token, "POST", { name: "Carta" }), { params: Promise.resolve({ restaurantId }) });
    const menuId = ((await menu.json()) as { menu: { id: string } }).menu.id;
    return { userId, token, restaurantId, menuId };
  }

  const draft = { sections: [{ id: "s1", name: "Tapas" }], items: [{ id: "i1", sectionId: "s1", name: "Croquetas", priceMinor: 700, tags: [] }] };

  it("shows guests only what was published", async () => {
    const { token, restaurantId, menuId } = await setUp();
    const params = { params: Promise.resolve({ restaurantId, menuId }) };
    await expect(getGuestRestaurant(restaurantId)).resolves.toMatchObject({ restaurant: { name: "Casa Verde" }, menus: [] });

    const empty = await publishRoute(call(token, "POST"), params);
    expect(empty.status).toBe(400);
    expect(await empty.json()).toMatchObject({ code: "invalid_menu" });

    await putDraftRoute(call(token, "PUT", draft), params);
    const published = await publishRoute(call(token, "POST"), params);
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ menu: { id: menuId }, publishedAt: expect.any(String) });

    // Later edits stay in the draft until the owner publishes again.
    await putDraftRoute(call(token, "PUT", { ...draft, items: [{ ...draft.items[0], name: "Tortilla" }] }), params);
    const guest = await getGuestRestaurant(restaurantId);
    expect(guest?.menus).toHaveLength(1);
    expect(guest?.menus[0]).toMatchObject({ id: menuId, name: "Carta", items: [{ name: "Croquetas" }], translations: {} });
    expect(guest?.restaurant).not.toHaveProperty("createdAt");
  });

  it("keeps guest pages online for 30 days after the trial, then takes them offline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    const { restaurantId } = await setUp();
    vi.setSystemTime(start + 45 * day);
    await expect(getGuestRestaurant(restaurantId)).resolves.not.toBeNull();
    vi.setSystemTime(start + 61 * day);
    await expect(getGuestRestaurant(restaurantId)).resolves.toBeNull();
  });

  it("finds nothing for unknown restaurants", async () => {
    await expect(getGuestRestaurant("zzzzzzzzzz")).resolves.toBeNull();
  });
});
