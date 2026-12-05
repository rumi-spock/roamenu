import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normaliseMenuDraft, restaurantLimits, restaurantSlug, InvalidMenuError, type AccountAccess } from "@roamenu/contracts";
import { DELETE as deleteMenuRoute, PATCH as renameMenuRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/route";
import { GET as getDraftRoute, PUT as putDraftRoute } from "../src/app/api/restaurants/[restaurantId]/menus/[menuId]/draft/route";
import { GET as listMenusRoute, POST as createMenuRoute, PUT as reorderMenusRoute } from "../src/app/api/restaurants/[restaurantId]/menus/route";
import { DELETE as deleteRestaurantRoute, GET as getRestaurantRoute, PATCH as patchRestaurantRoute } from "../src/app/api/restaurants/[restaurantId]/route";
import { GET as listRestaurantsRoute, POST as createRestaurantRoute } from "../src/app/api/restaurants/route";
import { DELETE as deleteProfileRoute } from "../src/app/api/profile/route";
import { deleteUserAccount } from "../src/services/account-deletion";
import { accessFromRecord } from "../src/services/account-subscription";
import { createMobileAuthToken } from "../src/services/mobile-auth-token";
import { createRestaurant, deleteRestaurant, SubscriptionRequiredError, updateRestaurant } from "../src/services/restaurant-store";

const day = 24 * 60 * 60 * 1000;

function signedInUser(): { userId: string; token: string } {
  // A Google user: their email is confirmed, so they may add restaurants (password accounts must confirm first).
  const userId = `google-${randomUUID()}`;
  return { userId, token: createMobileAuthToken({ id: userId }) };
}

function call(token: string | null, method: string, body?: unknown): Request {
  return new Request("http://localhost/api/restaurants", {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

async function newRestaurant(token: string, body: Record<string, unknown> = {}): Promise<{ id: string; guestLanguages: string[] }> {
  const response = await createRestaurantRoute(call(token, "POST", { name: "Casa Verde", sourceLanguage: "es", currency: "eur", ...body }));
  expect(response.status).toBe(201);
  return ((await response.json()) as { restaurant: { id: string; guestLanguages: string[] } }).restaurant;
}

async function newMenu(token: string, restaurantId: string, name: string): Promise<string> {
  const response = await createMenuRoute(call(token, "POST", { name }), params({ restaurantId }));
  expect(response.status).toBe(201);
  return ((await response.json()) as { menu: { id: string } }).menu.id;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("menu drafts", () => {
  const draft = {
    sections: [{ id: "s1", name: "  Entrantes  " }],
    items: [
      { id: "i1", sectionId: "s1", number: " 1 ", priceMinor: 950, name: "Pulpo a la gallega", description: "Pulpo, pimentón", tags: ["molluscs", "unknown"] },
      { id: "i2", sectionId: null, priceInPence: 500, name: "Pan", description: 3 },
    ],
  };

  it("keeps a valid draft, trimming text and dropping unknown tags", () => {
    expect(normaliseMenuDraft(draft)).toEqual({
      sections: [{ id: "s1", name: "Entrantes" }],
      items: [
        { id: "i1", sectionId: "s1", number: "1", priceMinor: 950, name: "Pulpo a la gallega", description: "Pulpo, pimentón", tags: ["molluscs"] },
        { id: "i2", sectionId: null, number: null, priceMinor: 500, name: "Pan", description: "", tags: [] },
      ],
    });
  });

  it("accepts an empty draft, for a menu typed in by hand", () => {
    expect(normaliseMenuDraft({ sections: [], items: [] })).toEqual({ sections: [], items: [] });
  });

  it("rejects repeated IDs, unknown headings and nameless dishes", () => {
    expect(() => normaliseMenuDraft({ ...draft, items: [draft.items[0], { ...draft.items[1], id: "s1" }] })).toThrow(InvalidMenuError);
    expect(() => normaliseMenuDraft({ ...draft, items: [{ ...draft.items[0], sectionId: "missing" }] })).toThrow(InvalidMenuError);
    expect(() => normaliseMenuDraft({ ...draft, items: [{ ...draft.items[0], sectionId: 5 }] })).toThrow(InvalidMenuError);
    expect(() => normaliseMenuDraft({ ...draft, items: [{ ...draft.items[0], name: "   " }] })).toThrow(InvalidMenuError);
    expect(() => normaliseMenuDraft({ ...draft, items: [{ ...draft.items[0], id: "has space" }] })).toThrow(InvalidMenuError);
  });

  it("makes readable link slugs", () => {
    expect(restaurantSlug("Café Ñandú & Bar!")).toBe("cafe-nandu-bar");
    expect(restaurantSlug("寿司")).toBe("menu");
  });
});

describe("account access", () => {
  const now = Date.UTC(2026, 11, 3);

  it("has no access before the first trial", () => {
    expect(accessFromRecord(null, now)).toMatchObject({ status: "none", plan: null });
  });

  it("gives the all-languages plan during the trial", () => {
    expect(accessFromRecord({ plan: "languages_all", trialEndsAt: now + day, activeUntil: null }, now))
      .toMatchObject({ status: "trial", plan: "languages_all", guestLanguageLimit: 31 });
  });

  it("uses the paid plan while it is active, even during a trial", () => {
    expect(accessFromRecord({ plan: "languages_10", trialEndsAt: now + day, activeUntil: now + 2 * day }, now))
      .toMatchObject({ status: "active", plan: "languages_10", guestLanguageLimit: 10 });
  });

  it("keeps guest pages online for 30 days after the end, then takes them offline", () => {
    const ended = { plan: "languages_20" as const, trialEndsAt: now - 60 * day, activeUntil: now - 29 * day };
    expect(accessFromRecord(ended, now)).toMatchObject({ status: "grace", plan: "languages_20" });
    expect(accessFromRecord({ ...ended, activeUntil: now - 31 * day }, now)).toMatchObject({ status: "offline", plan: "languages_20" });
    expect(accessFromRecord({ plan: "languages_10", trialEndsAt: now - day, activeUntil: null }, now)).toMatchObject({ status: "grace", plan: "languages_all" });
  });
});

describe("restaurant routes", () => {
  it("require sign-in", async () => {
    expect((await listRestaurantsRoute(call(null, "GET"))).status).toBe(401);
    expect((await createRestaurantRoute(call(null, "POST", { name: "X", sourceLanguage: "en" }))).status).toBe(401);
  });

  it("create the first restaurant with a trial and every other language", async () => {
    const { token } = signedInUser();
    const response = await createRestaurantRoute(call(token, "POST", { name: " Casa  Verde ", sourceLanguage: "es", currency: "eur" }));
    expect(response.status).toBe(201);
    const body = (await response.json()) as { restaurant: Record<string, unknown> & { guestLanguages: string[] }; access: AccountAccess };
    expect(body.restaurant).toMatchObject({ name: "Casa Verde", slug: "casa-verde", sourceLanguage: "es", currency: "EUR" });
    expect(body.restaurant.id).toMatch(/^[2-9a-z]{10}$/);
    expect(body.restaurant.guestLanguages).toHaveLength(31);
    expect(body.restaurant.guestLanguages).not.toContain("es");
    expect(body.access).toMatchObject({ status: "trial", plan: "languages_all" });

    const list = (await (await listRestaurantsRoute(call(token, "GET"))).json()) as { restaurants: unknown[]; access: AccountAccess };
    expect(list.restaurants).toHaveLength(1);
    expect(list.access.status).toBe("trial");
  });

  it("reject invalid details and a second restaurant", async () => {
    const { token } = signedInUser();
    const invalid = await createRestaurantRoute(call(token, "POST", { name: "Casa", sourceLanguage: "xx" }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "invalid_restaurant" });
    expect((await createRestaurantRoute(call(token, "POST", "not json"))).status).toBe(400);

    await newRestaurant(token);
    const second = await createRestaurantRoute(call(token, "POST", { name: "Second", sourceLanguage: "en" }));
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "restaurant_limit_reached" });
  });

  it("hide restaurants from other accounts", async () => {
    const owner = signedInUser();
    const other = signedInUser();
    const { id } = await newRestaurant(owner.token);
    expect((await getRestaurantRoute(call(other.token, "GET"), params({ restaurantId: id }))).status).toBe(404);
    expect((await patchRestaurantRoute(call(other.token, "PATCH", { name: "Mine" }), params({ restaurantId: id }))).status).toBe(404);
    expect((await deleteRestaurantRoute(call(other.token, "DELETE"), params({ restaurantId: id }))).status).toBe(404);
  });

  it("update the name and languages, but never the menu language", async () => {
    const { token } = signedInUser();
    const { id } = await newRestaurant(token);
    const updated = await patchRestaurantRoute(call(token, "PATCH", { name: "Casa Azul", guestLanguages: ["en", "de", "es", "en"] }), params({ restaurantId: id }));
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ restaurant: { name: "Casa Azul", slug: "casa-azul", guestLanguages: ["en", "de"], currency: "EUR" } });

    const changedSource = await patchRestaurantRoute(call(token, "PATCH", { sourceLanguage: "fr" }), params({ restaurantId: id }));
    expect(changedSource.status).toBe(400);
  });

  it("limit guest languages to the plan", async () => {
    const { userId } = signedInUser();
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "en" });
    const tenLanguagePlan: AccountAccess = { status: "active", plan: "languages_10", guestLanguageLimit: 10, endsAt: null };
    const eleven = ["es", "pt", "nl", "uk", "ro", "lt", "sv", "fi", "nb", "da", "tr"];
    await expect(updateRestaurant(restaurant, { guestLanguages: eleven }, tenLanguagePlan)).rejects.toMatchObject({ limit: 10 });
    await expect(updateRestaurant(restaurant, { guestLanguages: eleven.slice(0, 10) }, tenLanguagePlan)).resolves.toMatchObject({ guestLanguages: eleven.slice(0, 10) });
    // Languages chosen on a bigger plan stay until the owner changes them.
    await expect(updateRestaurant(restaurant, { name: "Casa Nueva" }, tenLanguagePlan)).resolves.toMatchObject({ name: "Casa Nueva" });
  });

  it("stop changes after the trial but still allow reading and deleting", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { userId, token: firstToken } = signedInUser();
    const { id } = await newRestaurant(firstToken);
    vi.setSystemTime(Date.now() + (restaurantLimits.trialDays + 1) * day);
    // Sign-in tokens last 30 days too, so sign in again.
    const token = createMobileAuthToken({ id: userId });

    const patch = await patchRestaurantRoute(call(token, "PATCH", { name: "Later" }), params({ restaurantId: id }));
    expect(patch.status).toBe(402);
    expect(await patch.json()).toMatchObject({ code: "subscription_required", access: { status: "grace" } });
    expect((await createMenuRoute(call(token, "POST", { name: "Lunch" }), params({ restaurantId: id }))).status).toBe(402);
    expect((await getRestaurantRoute(call(token, "GET"), params({ restaurantId: id }))).status).toBe(200);
    expect((await deleteRestaurantRoute(call(token, "DELETE"), params({ restaurantId: id }))).status).toBe(200);
    expect((await getRestaurantRoute(call(token, "GET"), params({ restaurantId: id }))).status).toBe(404);
  });

  it("give each account one trial, even after the account is deleted", async () => {
    const { userId } = signedInUser();
    const { restaurant } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "en" });
    await deleteRestaurant(restaurant.id);
    await deleteUserAccount(userId);
    await expect(createRestaurant(userId, { name: "Casa", sourceLanguage: "en" })).rejects.toBeInstanceOf(SubscriptionRequiredError);
  });
});

describe("account deletion with a restaurant", () => {
  it("is refused until the restaurant is deleted", async () => {
    const { token } = signedInUser();
    const { id } = await newRestaurant(token);
    const refused = await deleteProfileRoute(call(token, "DELETE"));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "owns_restaurants", restaurants: 1 });

    expect((await deleteRestaurantRoute(call(token, "DELETE"), params({ restaurantId: id }))).status).toBe(200);
    expect((await deleteProfileRoute(call(token, "DELETE"))).status).toBe(200);
  });
});

describe("menu routes", () => {
  it("add, order, rename and delete menus", async () => {
    const { token } = signedInUser();
    const { id: restaurantId } = await newRestaurant(token);
    const lunch = await newMenu(token, restaurantId, "Lunch");
    const dinner = await newMenu(token, restaurantId, "Dinner");
    const drinks = await newMenu(token, restaurantId, "Drinks");

    const reordered = await reorderMenusRoute(call(token, "PUT", { menuIds: [drinks, lunch, dinner] }), params({ restaurantId }));
    expect(await reordered.json()).toMatchObject({ menus: [{ id: drinks, position: 0 }, { id: lunch, position: 1 }, { id: dinner, position: 2 }] });
    expect((await reorderMenusRoute(call(token, "PUT", { menuIds: [drinks, lunch] }), params({ restaurantId }))).status).toBe(400);

    const renamed = await renameMenuRoute(call(token, "PATCH", { name: "Wines" }), params({ restaurantId, menuId: drinks }));
    expect(await renamed.json()).toMatchObject({ menu: { name: "Wines" } });

    expect((await deleteMenuRoute(call(token, "DELETE"), params({ restaurantId, menuId: lunch }))).status).toBe(200);
    const listed = (await (await listMenusRoute(call(token, "GET"), params({ restaurantId }))).json()) as { menus: Array<{ id: string; position: number }> };
    expect(listed.menus.map((menu) => [menu.id, menu.position])).toEqual([[drinks, 0], [dinner, 1]]);
  });

  it("stop at the menu limit", async () => {
    const { token } = signedInUser();
    const { id: restaurantId } = await newRestaurant(token);
    for (let index = 0; index < restaurantLimits.menusPerRestaurant; index += 1) await newMenu(token, restaurantId, `Menu ${index}`);
    const over = await createMenuRoute(call(token, "POST", { name: "One more" }), params({ restaurantId }));
    expect(over.status).toBe(409);
    expect(await over.json()).toMatchObject({ code: "menu_limit_reached" });
  });

  it("save and read drafts, only within the restaurant", async () => {
    const { token } = signedInUser();
    const { id: restaurantId } = await newRestaurant(token);
    const menuId = await newMenu(token, restaurantId, "Lunch");
    expect(await (await getDraftRoute(call(token, "GET"), params({ restaurantId, menuId }))).json()).toMatchObject({ draft: { sections: [], items: [] } });

    const draft = { sections: [{ id: "s1", name: "Tapas" }], items: [{ id: "i1", sectionId: "s1", name: "Croquetas", priceMinor: 700, tags: ["dairy"] }] };
    const saved = await putDraftRoute(call(token, "PUT", draft), params({ restaurantId, menuId }));
    expect(saved.status).toBe(200);
    const read = (await (await getDraftRoute(call(token, "GET"), params({ restaurantId, menuId }))).json()) as { draft: { items: unknown[] } };
    expect(read.draft.items).toEqual([{ id: "i1", sectionId: "s1", number: null, priceMinor: 700, name: "Croquetas", description: "", tags: ["dairy"] }]);

    const invalid = await putDraftRoute(call(token, "PUT", { sections: [], items: [{ id: "i1", name: "" }] }), params({ restaurantId, menuId }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "invalid_menu" });

    const other = signedInUser();
    const { id: otherRestaurantId } = await newRestaurant(other.token);
    expect((await getDraftRoute(call(other.token, "GET"), params({ restaurantId: otherRestaurantId, menuId }))).status).toBe(404);
    expect((await putDraftRoute(call(other.token, "PUT", draft), params({ restaurantId: otherRestaurantId, menuId }))).status).toBe(404);
  });
});
