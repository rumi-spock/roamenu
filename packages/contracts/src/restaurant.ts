import { readDietaryTags, type DietaryTag } from './dietary';
import { isMenuScanLanguage, menuScanLanguages, type MenuScanLanguage } from './languages';
import { InvalidMenuError, readPriceMinor, sharedMenuLimits } from './menu';

// Roamenu Biz: restaurants publish their own menus, which guests read on the website.
// See docs/restaurants.md for the plan and the reasons behind these numbers.

export type SubscriptionPlanId = 'languages_10' | 'languages_20' | 'languages_all';

/** Every language a guest page can show, besides the restaurant's own. */
const allGuestLanguages = menuScanLanguages.length - 1;

export const subscriptionPlans: Record<SubscriptionPlanId, { guestLanguages: number; priceUsd: number }> = {
  languages_10: { guestLanguages: 10, priceUsd: 4.99 },
  languages_20: { guestLanguages: 20, priceUsd: 5.99 },
  languages_all: { guestLanguages: allGuestLanguages, priceUsd: 6.99 },
};

/**
 * Store products (App Store and Google Play), all auto-renewing monthly subscriptions in one
 * subscription group, so the stores handle upgrades and downgrades. Set up in RevenueCat under one
 * entitlement, `revenueCatEntitlement`.
 */
export const subscriptionProducts: Record<string, SubscriptionPlanId> = {
  roamenu_biz_10_monthly: 'languages_10',
  roamenu_biz_20_monthly: 'languages_20',
  roamenu_biz_all_monthly: 'languages_all',
};
export const revenueCatEntitlement = 'biz';

/** The plan a store product gives. Google Play IDs can carry a base plan (`product:base-plan`). */
export function planForProduct(productId: string | null | undefined): SubscriptionPlanId | null {
  const id = (productId ?? '').split(':')[0] ?? '';
  return subscriptionProducts[id] ?? null;
}

/** The plan a trial gives. */
export const trialPlan: SubscriptionPlanId = 'languages_all';

export const restaurantLimits = {
  restaurantsPerAccount: 1,
  menusPerRestaurant: 20,
  name: 120,
  menuName: 80,
  trialDays: 30,
  /** After a trial or subscription ends, guest pages stay online for this long, read-only. */
  offlineAfterDays: 30,
  /** After a trial or subscription ends, the restaurant is deleted after this long. */
  deleteAfterDays: 60,
  monthlyUploads: 1,
  firstMonthUploads: 5,
  pagesPerUpload: 10,
  monthlyEdits: 10,
  monthlyLanguageChanges: 2,
} as const;

/**
 * - `none`: never subscribed and no trial yet; creating the first restaurant starts the trial.
 * - `trial`, `active`: the owner can change everything.
 * - `grace`: ended less than `offlineAfterDays` ago; guest pages stay online, nothing can change.
 * - `offline`: ended longer ago; guest pages are offline until the owner subscribes again.
 */
export type AccountAccessStatus = 'none' | 'trial' | 'active' | 'grace' | 'offline';

export type AccountAccess = {
  status: AccountAccessStatus;
  plan: SubscriptionPlanId | null;
  /** How many guest languages the owner may choose now. */
  guestLanguageLimit: number;
  /** When the trial or subscription ends (or ended), as an ISO date. */
  endsAt: string | null;
  /** When the current paid month began (the last renewal), when the store said. */
  periodStartsAt?: string | null;
};

/**
 * The guest languages guests see now. After a downgrade, only as many as the plan allows, in the
 * owner's order, until the owner picks which to keep; the others stay stored.
 */
export function activeGuestLanguages(guestLanguages: MenuScanLanguage[], access: AccountAccess): MenuScanLanguage[] {
  return guestLanguages.slice(0, access.guestLanguageLimit);
}

export function canChangeRestaurants(access: AccountAccess): boolean {
  return access.status === 'trial' || access.status === 'active';
}

export type Restaurant = {
  /** Short and permanent: printed in the QR code. */
  id: string;
  name: string;
  /** For readable links (/r/:id/:slug); changes with the name. */
  slug: string;
  /** The menu's own language, which every translation comes from. Can't be changed later. */
  sourceLanguage: MenuScanLanguage;
  currency: string | null;
  /** The languages guests can choose, besides `sourceLanguage`. */
  guestLanguages: MenuScanLanguage[];
  createdAt: string;
};

export type RestaurantMenu = {
  id: string;
  restaurantId: string;
  name: string;
  /** Order on the guest page, from 0. */
  position: number;
  updatedAt: string;
};

export type MenuDraftSection = { id: string; name: string };

/** A dish in the owner's language. Translations are stored separately, per entry and language. */
export type MenuDraftItem = {
  id: string;
  /** The heading it appears under, or null for dishes before any heading. */
  sectionId: string | null;
  number: string | null;
  /** In the currency's smallest unit, as in MenuItem. */
  priceMinor: number | null;
  name: string;
  description: string;
  tags: DietaryTag[];
  /** A set menu: one price for several courses, shown as a heading over the dishes after it. */
  isSetMenu?: boolean;
};

/** What the owner edits. Sections and items are in display order. */
export type MenuDraft = {
  sections: MenuDraftSection[];
  items: MenuDraftItem[];
};

export class InvalidRestaurantError extends Error {}

// Starts with a letter or digit: IDs starting with `_` are reserved, such as menuNameEntryId.
const entryIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const currencyPattern = /^[A-Z]{3}$/;

function truncate(value: string, maximumLength: number): string {
  return Array.from(value.replaceAll('\u0000', '')).slice(0, maximumLength).join('');
}

/** Trims and collapses spaces; throws when nothing is left. */
function requiredText(value: unknown, maximumLength: number, error: () => Error): string {
  if (typeof value !== 'string') throw error();
  const text = truncate(value.trim().replace(/\s+/g, ' '), maximumLength);
  if (text.length === 0) throw error();
  return text;
}

export function normaliseRestaurantName(value: unknown): string {
  return requiredText(value, restaurantLimits.name, () => new InvalidRestaurantError('Invalid restaurant name.'));
}

export function normaliseMenuName(value: unknown): string {
  return requiredText(value, restaurantLimits.menuName, () => new InvalidRestaurantError('Invalid menu name.'));
}

/** An ISO 4217 code such as "EUR", or null. */
export function normaliseCurrency(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !currencyPattern.test(value.trim().toUpperCase())) {
    throw new InvalidRestaurantError('Invalid currency.');
  }
  return value.trim().toUpperCase();
}

export function normaliseSourceLanguage(value: unknown): MenuScanLanguage {
  if (typeof value !== 'string' || !isMenuScanLanguage(value)) throw new InvalidRestaurantError('Invalid language.');
  return value;
}

/** Known, unique languages other than the source, in the order given. The plan limit is checked separately. */
export function normaliseGuestLanguages(value: unknown, sourceLanguage: MenuScanLanguage): MenuScanLanguage[] {
  if (!Array.isArray(value)) throw new InvalidRestaurantError('Invalid languages.');
  const languages: MenuScanLanguage[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !isMenuScanLanguage(entry)) throw new InvalidRestaurantError('Invalid languages.');
    if (entry !== sourceLanguage && !languages.includes(entry)) languages.push(entry);
  }
  return languages;
}

/** The address part of a restaurant link: lowercase ASCII letters, digits and dashes. */
export function restaurantSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'menu';
}

function entryId(value: unknown, seen: Set<string>): string {
  if (typeof value !== 'string' || !entryIdPattern.test(value) || seen.has(value)) {
    throw new InvalidMenuError('Invalid menu entry id.');
  }
  seen.add(value);
  return value;
}

/**
 * Validates a draft, throwing InvalidMenuError when it is unusable. An empty draft is valid: a menu
 * typed in by hand starts empty. IDs must be unique across sections and items, because translations
 * are stored by ID.
 */
export function normaliseMenuDraft(value: unknown): MenuDraft {
  if (!value || typeof value !== 'object') throw new InvalidMenuError('Invalid menu.');
  const draft = value as Record<string, unknown>;
  if (!Array.isArray(draft.sections) || !Array.isArray(draft.items)) throw new InvalidMenuError('Invalid menu.');
  const limits = sharedMenuLimits;
  if (draft.sections.length > limits.sections || draft.items.length > limits.items) {
    throw new InvalidMenuError('Too many menu entries.');
  }

  const seen = new Set<string>();
  const sections = draft.sections.map((entry): MenuDraftSection => {
    if (!entry || typeof entry !== 'object') throw new InvalidMenuError('Invalid menu section.');
    const source = entry as Record<string, unknown>;
    return {
      id: entryId(source.id, seen),
      name: requiredText(source.name, limits.section, () => new InvalidMenuError('Invalid menu section name.')),
    };
  });
  const sectionIds = new Set(sections.map((section) => section.id));

  const items = draft.items.map((entry): MenuDraftItem => {
    if (!entry || typeof entry !== 'object') throw new InvalidMenuError('Invalid menu item.');
    const source = entry as Record<string, unknown>;
    const sectionId = typeof source.sectionId === 'string' ? source.sectionId : null;
    if ((sectionId === null && source.sectionId != null) || (sectionId !== null && !sectionIds.has(sectionId))) {
      throw new InvalidMenuError('Invalid menu item section.');
    }
    const number = typeof source.number === 'string' ? truncate(source.number.trim(), limits.number) : '';
    return {
      id: entryId(source.id, seen),
      sectionId,
      number: number || null,
      priceMinor: readPriceMinor(source),
      name: requiredText(source.name, limits.name, () => new InvalidMenuError('Invalid menu item name.')),
      description:
        typeof source.description === 'string' ? truncate(source.description.trim(), limits.description) : '',
      tags: readDietaryTags(source.tags) ?? [],
      ...(source.isSetMenu === true ? { isSetMenu: true } : {}),
    };
  });

  return { sections, items };
}

/** A dish, heading or menu name in one guest language. */
export type EntryTranslation = { name: string; description: string; pronunciation: string | null };

/** The menu name and entries (by ID) in one guest language. */
export type MenuTranslation = { menuName: string | null; entries: Record<string, EntryTranslation> };

/** What guests see: the draft as it was when the owner published it, with its translations. */
export type PublishedMenu = {
  id: string;
  /** The current menu name: renaming shows at once, without publishing again. */
  name: string;
  publishedAt: string;
  sections: MenuDraftSection[];
  items: MenuDraftItem[];
  /** By guest language. Filled in by translation (docs/restaurants.md, phase D); a language without one shows the original. */
  translations: Partial<Record<MenuScanLanguage, MenuTranslation>>;
};

/** A restaurant's public page: its published menus, in order. */
export type GuestRestaurant = {
  restaurant: Pick<Restaurant, 'id' | 'name' | 'slug' | 'sourceLanguage' | 'currency' | 'guestLanguages'>;
  menus: PublishedMenu[];
};

function readEntryTranslation(value: unknown): EntryTranslation | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  if (typeof source.name !== 'string' || source.name.trim().length === 0) return null;
  return {
    name: source.name,
    description: typeof source.description === 'string' ? source.description : '',
    pronunciation: typeof source.pronunciation === 'string' && source.pronunciation ? source.pronunciation : null,
  };
}

/** Reads stored translations, keeping only known languages and well-formed entries. */
export function readMenuTranslations(value: unknown): Partial<Record<MenuScanLanguage, MenuTranslation>> {
  const translations: Partial<Record<MenuScanLanguage, MenuTranslation>> = {};
  if (!value || typeof value !== 'object') return translations;
  for (const [language, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!isMenuScanLanguage(language) || !raw || typeof raw !== 'object') continue;
    const source = raw as Record<string, unknown>;
    const entries: Record<string, EntryTranslation> = {};
    if (source.entries && typeof source.entries === 'object') {
      for (const [id, entry] of Object.entries(source.entries as Record<string, unknown>)) {
        const translation = readEntryTranslation(entry);
        if (translation) entries[id] = translation;
      }
    }
    translations[language] = {
      menuName: typeof source.menuName === 'string' && source.menuName ? source.menuName : null,
      entries,
    };
  }
  return translations;
}

/** The translation entry for a menu's name. Draft IDs can't start with `_`, so it never clashes. */
export const menuNameEntryId = '_menu';

/**
 * A restaurant has one menu, created with this name when it is first opened; the scan sorts dishes
 * under the menu's own headings. Older restaurants may have several, each with its own name.
 */
export const defaultMenuName = 'Menu';

export type MenuEntryKind = 'menu' | 'heading' | 'dish';

/**
 * - `current`: made from the text as it is now.
 * - `outdated`: an AI translation of older text; Sync replaces it.
 * - `needs_review`: the owner's own translation of older text; Sync never overwrites it.
 */
export type TranslationState = 'current' | 'outdated' | 'needs_review';

export type StoredTranslation = EntryTranslation & { origin: 'ai' | 'owner'; state: TranslationState };

/** GET /api/restaurants/:id/menus/:menuId/translations */
export type MenuTranslationStatus = {
  languages: MenuScanLanguage[];
  /** By entry ID (`_menu` for the menu name), then language. A missing language isn't translated yet. */
  entries: Record<string, Partial<Record<MenuScanLanguage, StoredTranslation>>>;
  /** Entry and language pairs Sync would translate. */
  toTranslate: number;
  /** Entries Sync would count as edits. When they are more than the edits left, Sync uses one upload instead. */
  editsNeeded: number;
  needsReview: number;
};

/** What the account has used of its plan in the current trial or month. */
export type AccountUsage = {
  periodEndsAt: string | null;
  uploadsUsed: number;
  uploadsLimit: number;
  editsUsed: number;
  editsLimit: number;
  /** Guest languages added this period; each counts as one change. Removing one is free. */
  languageChangesUsed: number;
  languageChangesLimit: number;
};

/** POST /api/restaurants/:id/menus/:menuId/sync */
export type TranslationSyncResult = {
  translatedLanguages: MenuScanLanguage[];
  /** Languages that failed this time; syncing again retries them without using edits. */
  failedLanguages: MenuScanLanguage[];
  /** What the sync used: edits, one upload (for a change too big for the edits left), or nothing. */
  charged: 'edits' | 'upload' | null;
  edits: number;
  usage: AccountUsage;
};

/** Reads an owner's translation of one entry. */
export function normaliseEntryTranslation(value: unknown): EntryTranslation {
  if (!value || typeof value !== 'object') throw new InvalidMenuError('Invalid translation.');
  const source = value as Record<string, unknown>;
  const limits = sharedMenuLimits;
  const pronunciation =
    typeof source.pronunciation === 'string' ? truncate(source.pronunciation.trim(), limits.pronunciation) : '';
  return {
    name: requiredText(source.name, limits.name, () => new InvalidMenuError('Invalid translation name.')),
    description: typeof source.description === 'string' ? truncate(source.description.trim(), limits.description) : '',
    pronunciation: pronunciation || null,
  };
}
