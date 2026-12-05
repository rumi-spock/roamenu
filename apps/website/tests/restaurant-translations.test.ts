import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { restaurantLimits, type AccountAccess, type MenuScanResult, type Restaurant } from "@roamenu/contracts";
import { POST as mockLogin } from "../src/app/api/mobile-auth/mock/route";
import { POST as syncRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/sync/route";
import { DELETE as resetRoute, PUT as overrideRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/translations/[entryId]/[language]/route";
import { GET as statusRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/translations/route";
import { POST as publishRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/publish/route";
import { getAccountAccess } from "../src/services/account-subscription";
import { getAccountUsage } from "../src/services/account-usage";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { normaliseTranslationPayload, translationPrompt, type MenuTranslator } from "../src/services/menu-translator";
import { addScannedPage, scanMenuPage, ScanAllowanceError, UploadExpiredError, type ScanPage } from "../src/services/restaurant-scan";
import { createMenu, createRestaurant, getGuestRestaurant, getMenuDraft, getRestaurantForMember, saveMenuDraft } from "../src/services/restaurant-store";
import { EditAllowanceError, menuEntries, planSync, sourceHash, syncTranslations } from "../src/services/restaurant-translations";

const draft = {
  sections: [{ id: "s1", name: "Entrantes" }],
  items: [
    { id: "i1", sectionId: "s1", name: "Pulpo a la gallega", description: "Con pimentón", priceMinor: 1250, tags: ["molluscs"] },
    { id: "i2", sectionId: "s1", name: "Croquetas", description: "", priceMinor: 900, tags: [] },
  ],
};

/** Prefixes text with the language, so tests can tell which call made it. */
function fakeTranslator(failing: string[] = []): MenuTranslator & { calls: Array<{ language: string; ids: string[] }> } {
  const calls: Array<{ language: string; ids: string[] }> = [];
  const translator = (async (request) => {
    calls.push({ language: request.targetLanguage, ids: request.entries.map((entry) => entry.id) });
    if (failing.includes(request.targetLanguage)) throw new Error("provider down");
    return Object.fromEntries(request.entries.map((entry) => [entry.id, {
      name: `${request.targetLanguage}:${entry.name}`,
      description: entry.description ? `${request.targetLanguage}:${entry.description}` : "",
      pronunciation: entry.kind === "dish" ? "say-it" : null,
    }]));
  }) as MenuTranslator & { calls: typeof calls };
  translator.calls = calls;
  return translator;
}

async function setUp(guestLanguages = ["en", "de"]): Promise<{ userId: string; token: string; restaurant: Restaurant; access: AccountAccess; menuId: string }> {
  const userId = `user-${randomUUID()}`;
  const { restaurant, access } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", currency: "EUR", guestLanguages });
  const menu = await createMenu(restaurant.id, { name: "Carta" });
  await saveMenuDraft(restaurant.id, menu.id, draft);
  return { userId, token: createMobileAuthToken({ id: userId }), restaurant, access, menuId: menu.id };
}

function call(token: string, method: string, body?: unknown): Request {
  return new Request("http://localhost/api", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("sync plan", () => {
  const entries = menuEntries("Carta", { sections: draft.sections, items: draft.items.map((item) => ({ ...item, number: null, tags: [] })) });
  const row = (entryId: string, language: "en" | "de", origin: "ai" | "owner" = "ai", hash?: string) => {
    const entry = entries.find((candidate) => candidate.id === entryId);
    return { entryId, language, name: "x", description: "", pronunciation: null, origin, sourceHash: hash ?? sourceHash(entry ?? entries[0]!) };
  };

  it("charges new entries as edits, but not what a scan added", () => {
    expect(planSync(entries, [], ["en"], []).chargeable.sort()).toEqual(["_menu", "i1", "i2", "s1"]);
    expect(planSync(entries, [], ["en"], ["s1", "i1", "i2"]).chargeable).toEqual(["_menu"]);
  });

  it("translates a new language for free", () => {
    const rows = entries.map((entry) => row(entry.id, "en"));
    const plan = planSync(entries, rows, ["en", "de"], []);
    expect(plan.chargeable).toEqual([]);
    expect(plan.work.get("de")).toHaveLength(4);
    expect(plan.work.has("en")).toBe(false);
  });

  it("redoes changed entries, and never the owner's own translations", () => {
    const rows = [...entries.map((entry) => row(entry.id, "en")), ...entries.map((entry) => row(entry.id, "de"))];
    rows[2] = row("i1", "en", "ai", "old");
    rows[6] = row("i1", "de", "owner", "old");
    const plan = planSync(entries, rows, ["en", "de"], []);
    expect(plan.work.get("en")?.map((entry) => entry.id)).toEqual(["i1"]);
    expect(plan.work.has("de")).toBe(false);
    expect(plan.needsReview).toBe(1);
    expect(plan.chargeable).toEqual(["i1"]);
  });

  it("ignores prices and tags", () => {
    const changed = menuEntries("Carta", { sections: draft.sections, items: draft.items.map((item) => ({ ...item, number: "9", priceMinor: 1, tags: ["fish" as const] })) });
    expect(changed.map(sourceHash)).toEqual(entries.map(sourceHash));
  });
});

describe("translator", () => {
  it("keeps one well-formed translation per requested entry", () => {
    const payload = { entries: [
      { id: "i1", name: " Octopus ", description: "x", pronunciation: "" },
      { id: "i1", name: "Again", description: "", pronunciation: null },
      { id: "zz", name: "Unknown", description: "", pronunciation: null },
      { id: "i2", name: "", description: "", pronunciation: null },
    ] };
    expect(normaliseTranslationPayload(payload, ["i1", "i2"])).toEqual({ i1: { name: "Octopus", description: "x", pronunciation: null } });
  });

  it("asks for every entry, from the restaurant's language into the guest's", () => {
    const prompt = translationPrompt({ sourceLanguage: "es", targetLanguage: "ja", entries: [{ id: "i1", kind: "dish", name: "Pulpo", description: "" }] });
    expect(prompt).toContain("from Spanish into Japanese");
    expect(prompt).toContain('"id":"i1"');
  });
});

describe("translation sync", () => {
  it("translates everything, then only what changed, counting changed dishes as edits", async () => {
    const { userId, restaurant, access, menuId } = await setUp();
    const translator = fakeTranslator();
    const first = await syncTranslations({ userId, access, restaurant, menuId, translator });
    // The heading and two dishes; the name of a restaurant's only menu isn't shown to guests, so it isn't translated.
    expect(first).toMatchObject({ translatedLanguages: ["en", "de"], failedLanguages: [], charged: "edits", edits: 3 });

    const again = await syncTranslations({ userId, access, restaurant, menuId, translator });
    expect(again).toMatchObject({ translatedLanguages: [], charged: null, edits: 0 });

    translator.calls.length = 0;
    await saveMenuDraft(restaurant.id, menuId, { ...draft, items: [{ ...draft.items[0], priceMinor: 1500 }, { ...draft.items[1], name: "Croquetas caseras" }] });
    const changed = await syncTranslations({ userId, access, restaurant, menuId, translator });
    expect(changed).toMatchObject({ charged: "edits", edits: 1 });
    expect(translator.calls.map((entry) => entry.ids)).toEqual([["i2"], ["i2"]]);
    expect(changed?.usage).toMatchObject({ editsUsed: 4, editsLimit: restaurantLimits.monthlyEdits });
  });

  it("uses an upload for a change bigger than the edits left, and refuses when neither is left", async () => {
    const { userId, restaurant, access, menuId } = await setUp(["en"]);
    const manyDishes = { sections: [], items: Array.from({ length: 12 }, (_, index) => ({ id: `d${index}`, sectionId: null, name: `Plato ${index}`, tags: [] })) };
    await saveMenuDraft(restaurant.id, menuId, manyDishes);
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() })).resolves.toMatchObject({ charged: "upload" });
    expect(await getAccountUsage(userId, access)).toMatchObject({ uploadsUsed: 1, editsUsed: 0 });

    // Use up the remaining uploads, then change everything again.
    for (let index = 1; index < restaurantLimits.firstMonthUploads; index += 1) {
      await saveMenuDraft(restaurant.id, menuId, { sections: [], items: manyDishes.items.map((item) => ({ ...item, name: `${item.name} v${index}` })) });
      await syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() });
    }
    await saveMenuDraft(restaurant.id, menuId, { sections: [], items: manyDishes.items.map((item) => ({ ...item, name: `${item.name} final` })) });
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() })).rejects.toBeInstanceOf(EditAllowanceError);
  });

  it("reports failed languages and retries them without using edits", async () => {
    const { userId, restaurant, access, menuId } = await setUp();
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator(["de"]) }))
      .resolves.toMatchObject({ translatedLanguages: ["en"], failedLanguages: ["de"], edits: 3 });
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() }))
      .resolves.toMatchObject({ translatedLanguages: ["de"], charged: null });
    expect(await getAccountUsage(userId, access)).toMatchObject({ editsUsed: 3 });
  });

  it("gives the edits back when every language fails", async () => {
    const { userId, restaurant, access, menuId } = await setUp(["en"]);
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator(["en"]) })).rejects.toThrow();
    expect(await getAccountUsage(userId, access)).toMatchObject({ editsUsed: 0 });
  });

  it("answers service_unavailable when no AI is configured", async () => {
    const { token, restaurant, menuId } = await setUp();
    const response = await syncRoute(call(token, "POST"), { params: Promise.resolve({ restaurantId: restaurant.id, menuId }) });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "service_unavailable" });
  });
});

describe("owner translations", () => {
  it("keeps the owner's translation, flags it when the dish changes, and resets to AI for free", async () => {
    const { userId, token, restaurant, access, menuId } = await setUp();
    await syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() });
    const params = (entryId: string, language: string) => ({ params: Promise.resolve({ restaurantId: restaurant.id, menuId, entryId, language }) });

    const saved = await overrideRoute(call(token, "PUT", { name: "Octopus, Galician style", description: "With paprika" }), params("i1", "en"));
    expect(await saved.json()).toMatchObject({ translation: { name: "Octopus, Galician style", origin: "owner", state: "current" } });
    expect((await overrideRoute(call(token, "PUT", { name: "X" }), params("i1", "fr"))).status).toBe(404);
    expect((await overrideRoute(call(token, "PUT", { name: "" }), params("i1", "en"))).status).toBe(400);

    await saveMenuDraft(restaurant.id, menuId, { ...draft, items: [{ ...draft.items[0], description: "Con pimentón y aceite" }, draft.items[1]] });
    const status = await (await statusRoute(call(token, "GET"), { params: Promise.resolve({ restaurantId: restaurant.id, menuId }) })).json();
    expect(status).toMatchObject({ needsReview: 1, editsNeeded: 1, entries: { i1: { en: { state: "needs_review", origin: "owner" }, de: { state: "outdated" } } } });

    const translator = fakeTranslator();
    await syncTranslations({ userId, access, restaurant, menuId, translator });
    expect(translator.calls).toEqual([{ language: "de", ids: ["i1"] }]);

    expect((await resetRoute(call(token, "DELETE"), params("i1", "en"))).status).toBe(200);
    await expect(syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() })).resolves.toMatchObject({ translatedLanguages: ["en"], charged: null });
  });

  it("translates menu names only when guests choose between menus (older restaurants)", async () => {
    const { userId, restaurant, access, menuId } = await setUp(["en"]);
    await createMenu(restaurant.id, { name: "Bebidas" });
    const translator = fakeTranslator();
    await syncTranslations({ userId, access, restaurant, menuId, translator });
    expect(translator.calls[0]?.ids).toContain("_menu");
  });

  it("publishes current translations only", async () => {
    const { userId, token, restaurant, access, menuId } = await setUp();
    await syncTranslations({ userId, access, restaurant, menuId, translator: fakeTranslator() });
    await saveMenuDraft(restaurant.id, menuId, { ...draft, items: [draft.items[0], { ...draft.items[1], name: "Tortilla" }] });
    expect((await publishRoute(call(token, "POST"), { params: Promise.resolve({ restaurantId: restaurant.id, menuId }) })).status).toBe(200);

    const guest = await getGuestRestaurant(restaurant.id);
    const english = guest?.menus[0]?.translations.en;
    expect(english?.menuName).toBeNull();
    expect(english?.entries.i1).toEqual({ name: "en:Pulpo a la gallega", description: "en:Con pimentón", pronunciation: "say-it" });
    expect(english?.entries.s1?.name).toBe("en:Entrantes");
    expect(english?.entries.i2).toBeUndefined();
  });
});

describe("owner scans", () => {
  const page = (names: string[], section = "Entrantes"): MenuScanResult => ({
    sourceLanguage: "Spanish",
    currency: "EUR",
    currencyEvidence: "€",
    sections: [section],
    items: names.map((name, index) => ({
      id: `menu-item-${index}`, number: null, priceMinor: 500, originalName: name, translatedName: name,
      pronunciation: null, description: "", allergens: [], tags: ["gluten"], section: 0, bounds: null,
    })),
  });

  it("adds pages to one upload, reusing headings, and translates them without edits", async () => {
    const userId = `user-${randomUUID()}`;
    const { restaurant, access } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", guestLanguages: ["en"] });
    const menu = await createMenu(restaurant.id, { name: "Carta" });
    const scanPage = vi.fn<ScanPage>().mockResolvedValueOnce(page(["Pan", "Aceitunas"])).mockResolvedValueOnce(page(["Flan"], "entrantes"));
    const base = { userId, access, restaurant, menuId: menu.id, image: { mimeType: "image/jpeg", dataBase64: "" }, mode: "replace" as const, deadline: Date.now() + 60_000, scanPage };

    const first = await scanMenuPage({ ...base, uploadId: null });
    expect(first).toMatchObject({ addedItems: 2, pagesLeft: restaurantLimits.pagesPerUpload - 1, usage: { uploadsUsed: 1 } });
    expect(scanPage).toHaveBeenCalledWith(expect.objectContaining({ language: "es" }));
    const second = await scanMenuPage({ ...base, uploadId: first?.uploadId ?? null });
    expect(second?.usage.uploadsUsed).toBe(1);
    expect(second?.draft.sections).toHaveLength(1);
    expect(second?.draft.items.map((item) => item.name)).toEqual(["Pan", "Aceitunas", "Flan"]);
    expect(second?.draft.items.every((item) => item.sectionId === second.draft.sections[0]?.id)).toBe(true);
    await expect(getRestaurantForMember(userId, restaurant.id)).resolves.toMatchObject({ currency: "EUR" });

    // The upload paid for the scanned headings and dishes, so translating them costs no edits.
    await expect(syncTranslations({ userId, access, restaurant, menuId: menu.id, translator: fakeTranslator() })).resolves.toMatchObject({ charged: null, edits: 0 });
    await expect(scanMenuPage({ ...base, uploadId: "someone-else" })).rejects.toBeInstanceOf(UploadExpiredError);
  });

  it("gives the upload back when the scan fails, and stops when none are left", async () => {
    const userId = `user-${randomUUID()}`;
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es" });
    const access = await getAccountAccess(userId);
    const menu = await createMenu(restaurant.id, { name: "Carta" });
    const base = { userId, access, restaurant, menuId: menu.id, image: { mimeType: "image/jpeg", dataBase64: "" }, uploadId: null, mode: "replace" as const, deadline: Date.now() + 60_000 };

    await expect(scanMenuPage({ ...base, scanPage: async () => { throw new Error("provider down"); } })).rejects.toThrow("provider down");
    expect(await getAccountUsage(userId, access)).toMatchObject({ uploadsUsed: 0 });
    for (let index = 0; index < restaurantLimits.firstMonthUploads; index += 1) {
      await scanMenuPage({ ...base, scanPage: async () => page([`Plato ${index}`]) });
    }
    await expect(scanMenuPage({ ...base, scanPage: async () => page(["Más"]) })).rejects.toBeInstanceOf(ScanAllowanceError);
    // A new upload replaces the menu.
    await expect(getMenuDraft(restaurant.id, menu.id)).resolves.toMatchObject({ draft: { items: [{ name: `Plato ${restaurantLimits.firstMonthUploads - 1}` }] } });
  });

  it("turns scan results into draft entries with fresh IDs", () => {
    const { draft: result, added } = addScannedPage({ sections: [], items: [] }, page(["Pan"]));
    expect(result.items[0]).toMatchObject({ name: "Pan", priceMinor: 500, tags: ["gluten"], number: null });
    expect(added).toHaveLength(2);
    expect(new Set(added).size).toBe(2);
  });
});

describe("mock sign-in", () => {
  function request(): Request {
    return new Request("http://localhost/api/mobile-auth/mock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ displayName: "Local Owner" }) });
  }

  it("works in development when switched on", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    try {
      const response = await mockLogin(request());
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ profile: { userId: expect.stringMatching(/^mock-/) } });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("is refused in production even when switched on", async () => {
    vi.stubEnv("ROAMENU_MOCK_AUTH", "1");
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect((await mockLogin(request())).status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
