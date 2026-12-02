import type { SharedMenu, SharedMenuItem } from "@roamenu/contracts";
import { matchLanguage, type SharedLanguage } from "@roamenu/shared-utils/translations";

export type MenuGroup = { heading: string | null; items: SharedMenuItem[] };

/**
 * Groups dishes under their menu headings, in the order the headings appear. Dishes without a
 * heading (or with an unknown one) come last, under `otherHeading` when the menu has headings.
 */
export function groupMenuItems(menu: SharedMenu, otherHeading = "Other dishes"): MenuGroup[] {
  const bySection = new Map<number, SharedMenuItem[]>();
  const unsectioned: SharedMenuItem[] = [];
  for (const item of menu.items) {
    const section = item.section;
    if (section !== null && section >= 0 && section < menu.sections.length) {
      const items = bySection.get(section) ?? [];
      items.push(item);
      bySection.set(section, items);
    } else {
      unsectioned.push(item);
    }
  }
  const groups: MenuGroup[] = menu.sections
    .map((heading, index) => ({ heading, items: bySection.get(index) ?? [] }))
    .filter((group) => group.items.length > 0);
  if (unsectioned.length > 0) groups.push({ heading: groups.length > 0 ? otherHeading : null, items: unsectioned });
  return groups;
}

/** The viewer's preferred locale from an Accept-Language header, for number formatting. */
export function preferredLocale(acceptLanguage: string | null): string {
  const tags = (acceptLanguage ?? "")
    .split(",")
    .map((part) => part.split(";")[0].trim())
    .filter((tag) => tag && tag !== "*");
  for (const tag of tags) {
    try {
      const [locale] = Intl.getCanonicalLocales(tag);
      if (locale) return locale;
    } catch {
      // Not a valid language tag; try the next one.
    }
  }
  return "en";
}

/** The page language: the first Accept-Language entry the app supports, otherwise English. */
export function pageLanguage(acceptLanguage: string | null): SharedLanguage {
  for (const part of (acceptLanguage ?? "").split(",")) {
    const language = matchLanguage(part.split(";")[0]);
    if (language) return language;
  }
  return "en";
}

/** Text direction for a page language. */
export function textDirection(language: string): "rtl" | "ltr" {
  return language === "ar" ? "rtl" : "ltr";
}

/** Share IDs are UUIDs; anything else can't exist, so it isn't worth a database query. */
export function isPlausibleShareId(shareId: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(shareId);
}
