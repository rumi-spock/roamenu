import type { DietaryTag, GuestRestaurant, MenuScanLanguage, PublishedMenu } from "@roamenu/contracts";
import { matchLanguage } from "@roamenu/shared-utils/translations";

// How a restaurant's public page (/r/:id) picks its language and lays out a published menu.

/** Remembers a guest's language choice, so scanning the QR code again opens the same language. */
export const guestLanguageCookie = "roamenu_menu_language";

/** Restaurant IDs are 10 characters from restaurant-store's alphabet; anything else isn't worth a query. */
export function isPlausibleRestaurantId(value: string): boolean {
  return /^[2-9a-hjkmnp-z]{10}$/.test(value);
}

/** The restaurant's own language first, then the guest languages in the owner's order. */
export function offeredLanguages(restaurant: GuestRestaurant["restaurant"]): MenuScanLanguage[] {
  return [restaurant.sourceLanguage, ...restaurant.guestLanguages.filter((language) => language !== restaurant.sourceLanguage)];
}

type LanguageSignals = { requested?: string | null; cookie?: string | null; acceptLanguage?: string | null };

/**
 * The first language the restaurant offers from: the `?lang=` choice, the remembered choice, the
 * browser's languages in order, then English, then the restaurant's own language.
 */
export function chooseGuestLanguage(restaurant: GuestRestaurant["restaurant"], signals: LanguageSignals): MenuScanLanguage {
  const offered = offeredLanguages(restaurant);
  const browser = (signals.acceptLanguage ?? "").split(",").map((part) => part.split(";")[0]);
  for (const candidate of [signals.requested, signals.cookie, ...browser, "en"]) {
    const language = matchLanguage(candidate);
    if (language && offered.includes(language)) return language;
  }
  return restaurant.sourceLanguage;
}

/** The `?lang=` value, when it names a language the restaurant offers. */
export function requestedLanguage(restaurant: GuestRestaurant["restaurant"], value: string | null | undefined): MenuScanLanguage | null {
  const language = matchLanguage(value);
  return language && offeredLanguages(restaurant).includes(language) ? language : null;
}

export type GuestDish = {
  id: string;
  number: string | null;
  priceMinor: number | null;
  /** In the guest's language when translated, otherwise as on the menu. */
  name: string;
  /** The name as on the menu, when it differs from `name`, so guests can point at it when ordering. */
  originalName: string | null;
  pronunciation: string | null;
  description: string;
  tags: DietaryTag[];
  isSetMenu: boolean;
};

export type GuestGroup = { id: string | null; heading: string | null; dishes: GuestDish[] };

export type GuestMenuView = {
  name: string;
  groups: GuestGroup[];
  /** Some dishes have no translation into the chosen language yet and are shown as written. */
  hasUntranslated: boolean;
  hasTags: boolean;
};

/**
 * Lays out a published menu in `language`. Dishes without a heading come first; headings without
 * dishes are left out. Anything not translated yet is shown as the owner wrote it.
 */
export function viewPublishedMenu(menu: PublishedMenu, language: MenuScanLanguage, sourceLanguage: MenuScanLanguage): GuestMenuView {
  const translation = language === sourceLanguage ? null : menu.translations[language] ?? null;
  let hasUntranslated = false;

  const dishes = menu.items.map((item) => {
    const translated = translation?.entries[item.id];
    if (language !== sourceLanguage && !translated) hasUntranslated = true;
    const dish: GuestDish = {
      id: item.id,
      number: item.number,
      priceMinor: item.priceMinor,
      name: translated?.name ?? item.name,
      originalName: translated && translated.name !== item.name ? item.name : null,
      pronunciation: translated?.pronunciation ?? null,
      description: translated ? translated.description || item.description : item.description,
      tags: item.tags,
      isSetMenu: item.isSetMenu === true,
    };
    return { sectionId: item.sectionId, dish };
  });

  const groups: GuestGroup[] = [];
  const headless = dishes.filter((entry) => entry.sectionId === null).map((entry) => entry.dish);
  if (headless.length > 0) groups.push({ id: null, heading: null, dishes: headless });
  for (const section of menu.sections) {
    const sectionDishes = dishes.filter((entry) => entry.sectionId === section.id).map((entry) => entry.dish);
    if (sectionDishes.length === 0) continue;
    const heading = translation?.entries[section.id]?.name;
    if (language !== sourceLanguage && !heading) hasUntranslated = true;
    groups.push({ id: section.id, heading: heading ?? section.name, dishes: sectionDishes });
  }

  return {
    name: translation?.menuName ?? menu.name,
    groups,
    hasUntranslated,
    hasTags: menu.items.some((item) => item.tags.length > 0),
  };
}

/** The page address for a language and menu, keeping the readable form when there is one. */
export function guestMenuHref(restaurant: GuestRestaurant["restaurant"], options: { language?: MenuScanLanguage; menuId?: string | null }): string {
  const query = new URLSearchParams();
  if (options.menuId) query.set("menu", options.menuId);
  if (options.language) query.set("lang", options.language);
  const search = query.toString();
  return `/r/${restaurant.id}/${restaurant.slug}${search ? `?${search}` : ""}`;
}
