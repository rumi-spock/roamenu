import { readDietaryTags, type DietaryTag } from './dietary';

/** Where a dish appears on the menu photo, as fractions (0–1) of the image size. */
export type MenuItemBounds = { x: number; y: number; width: number; height: number };

export type MenuItem = {
  id: string;
  number: string | null;
  /**
   * The price in the currency's smallest unit (cents, pence), or whole units for currencies
   * without decimals (yen, won). When the currency is unknown, 100 units per whole unit.
   */
  priceMinor: number | null;
  originalName: string;
  translatedName: string;
  pronunciation: string | null;
  description: string;
  /**
   * Allergen names in the scan's language, for display. Since tags were added, the server writes
   * them from `tags`; apps that know `tags` show those instead, in their own language.
   */
  allergens: string[];
  /** What the dish contains, from a fixed list. Absent in data from before December 2026. */
  tags?: DietaryTag[];
  section: number | null;
  bounds: MenuItemBounds | null;
  /**
   * A set menu: one price for several courses (prix fixe, menu du jour). Shown as a heading over
   * its dishes, which follow it without their own price; it can't be picked like a dish. Absent
   * in data from before December 2026, which means false.
   */
  isSetMenu?: boolean;
  /** The menu shows its own photo of this dish, so the app offers no photo search. Absent means false. */
  hasPhoto?: boolean;
  /**
   * A short image-search phrase from the scan, such as "pizza diavola salame piccante", so a
   * search for an ambiguous name finds the dish. Absent in data from before December 2026.
   */
  photoQuery?: string;
};

/** The response of POST /api/menu-scan. */
export type MenuScanResult = {
  sourceLanguage: string;
  currency: string | null;
  currencyEvidence: string | null;
  sections: string[];
  items: MenuItem[];
};

export type SharedMenuItem = Omit<MenuItem, 'bounds'>;

/** A menu sent to POST /api/menu-shares and returned by GET /api/menu-shares/:id. */
export type SharedMenu = {
  sourceLanguage: string;
  currency: string | null;
  sections: string[];
  items: SharedMenuItem[];
};

/**
 * Reads an item's price. Until Phase 5 the field was called `priceInPence`; data from older
 * app builds, saved scans, and stored shares may still use that name.
 */
export function readPriceMinor(source: Record<string, unknown>): number | null {
  const value = source.priceMinor ?? source.priceInPence;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** A usable locale for number formatting: `language` when it is a valid BCP 47 tag, otherwise English. */
function formattingLocale(language: string): string {
  try {
    return Intl.getCanonicalLocales(language)[0] ?? 'en';
  } catch {
    return 'en';
  }
}

/**
 * Formats a price for display. Without a known currency, shows the number with two decimals.
 * `language` should be a BCP 47 tag; anything else (such as "Japanese") formats in English.
 */
export function formatMenuPrice(priceMinor: number, currency: string | null, language: string): string {
  const locale = formattingLocale(language);
  if (!currency || currency === '__UNKNOWN__') {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      numberingSystem: 'latn',
    }).format(priceMinor / 100);
  }
  try {
    // The short symbol (¥ rather than JP¥): a menu has one currency, so it can't be confused.
    // Western digits, as printed on menus, even for Arabic readers.
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      numberingSystem: 'latn',
    });
    const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
    return formatter.format(priceMinor / 10 ** fractionDigits);
  } catch {
    // An unknown currency code.
    return `${currency} ${priceMinor}`;
  }
}

/**
 * A Google Images search for a dish, built on the device rather than by the AI, so it costs no
 * tokens. Searches the name as printed on the menu, which finds more authentic photos than a
 * translation; `language` only sets the language of Google's own page.
 */
/**
 * What to search for to see photos of a dish: the scan's photo phrase, or else the name as printed
 * with its section heading (such as "Diavola Pizzas"), which keeps names like Diavola or Regina
 * from finding people, cars or places.
 */
export function dishPhotoQuery(
  item: Pick<MenuItem, 'originalName' | 'photoQuery' | 'section'>,
  sections: readonly string[],
): string {
  const phrase = item.photoQuery?.trim();
  if (phrase) return phrase;
  const name = item.originalName.trim();
  const heading = item.section === null ? '' : (sections[item.section]?.trim() ?? '');
  return heading && !name.toLowerCase().includes(heading.toLowerCase()) ? `${name} ${heading}` : name;
}

/** A Google Images search for the query (see dishPhotoQuery), with Google's interface in the language. */
export function dishImageSearchUrl(query: string, language?: string): string {
  const encoded = encodeURIComponent(query.trim());
  const interfaceLanguage = language ? `&hl=${encodeURIComponent(language)}` : '';
  return `https://www.google.com/search?tbm=isch&q=${encoded}${interfaceLanguage}`;
}

export class InvalidMenuError extends Error {}

export const sharedMenuLimits = {
  items: 500,
  id: 120,
  number: 32,
  name: 300,
  photoQuery: 120,
  pronunciation: 300,
  description: 2_000,
  allergens: 30,
  allergen: 80,
  sections: 100,
  section: 120,
  sourceLanguage: 40,
  currency: 16,
} as const;

// Slices by code point so emoji and other astral characters are never split.
function truncate(value: string, maximumLength: number): string {
  return Array.from(value.replaceAll('\u0000', '')).slice(0, maximumLength).join('');
}

function stringValue(value: unknown, field: string, maximumLength: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new InvalidMenuError(`Invalid ${field}.`);
  return truncate(value.trim(), maximumLength);
}

function nullableStringValue(value: unknown, field: string, maximumLength: number): string | null {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim().length === 0)) return null;
  return stringValue(value, field, maximumLength);
}

/** Validates and trims a shared menu, throwing InvalidMenuError when it is unusable. */
export function normaliseSharedMenu(value: unknown): SharedMenu {
  if (typeof value === 'string') {
    try {
      return normaliseSharedMenu(JSON.parse(value) as unknown);
    } catch {
      throw new InvalidMenuError('Invalid menu.');
    }
  }
  if (!value || typeof value !== 'object') throw new InvalidMenuError('Invalid menu.');
  const menu = value as Record<string, unknown>;
  const limits = sharedMenuLimits;
  if (!Array.isArray(menu.sections) || !Array.isArray(menu.items)) throw new InvalidMenuError('Invalid menu.');
  if (menu.items.length === 0 || menu.items.length > limits.items) throw new InvalidMenuError('Invalid menu items.');

  const items = menu.items.map((item): SharedMenuItem => {
    if (!item || typeof item !== 'object') throw new InvalidMenuError('Invalid menu item.');
    const source = item as Record<string, unknown>;
    if (!Array.isArray(source.allergens)) throw new InvalidMenuError('Invalid menu item allergens.');
    return {
      id: stringValue(source.id, 'menu item id', limits.id),
      number: nullableStringValue(source.number, 'menu item number', limits.number),
      priceMinor: readPriceMinor(source),
      originalName: stringValue(source.originalName, 'menu item name', limits.name),
      translatedName: stringValue(source.translatedName, 'menu item translation', limits.name),
      pronunciation: nullableStringValue(source.pronunciation, 'menu item pronunciation', limits.pronunciation),
      description: typeof source.description === 'string' ? truncate(source.description, limits.description) : '',
      allergens: source.allergens
        .filter((allergen): allergen is string => typeof allergen === 'string')
        .slice(0, limits.allergens)
        .map((allergen) => truncate(allergen, limits.allergen)),
      ...(Array.isArray(source.tags) ? { tags: readDietaryTags(source.tags) } : {}),
      section:
        typeof source.section === 'number' && Number.isInteger(source.section) && source.section >= 0
          ? source.section
          : null,
      ...(source.isSetMenu === true ? { isSetMenu: true } : {}),
      ...(source.hasPhoto === true ? { hasPhoto: true } : {}),
      ...(typeof source.photoQuery === 'string' && source.photoQuery.trim()
        ? { photoQuery: truncate(source.photoQuery.trim(), limits.photoQuery) }
        : {}),
    };
  });

  return {
    sourceLanguage: stringValue(menu.sourceLanguage, 'source language', limits.sourceLanguage),
    currency: nullableStringValue(menu.currency, 'currency', limits.currency),
    sections: menu.sections
      .filter((section): section is string => typeof section === 'string')
      .slice(0, limits.sections)
      .map((section) => truncate(section.trim(), limits.section)),
    items,
  };
}
