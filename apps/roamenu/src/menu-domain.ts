import {
  displayDietaryTags,
  isPreferenceCategory,
  preferenceCategories,
  type FoodPreference,
  type MenuItem as ApiMenuItem,
  type MenuItemBounds,
  type MenuScanResult as ApiMenuScanResult,
  type PreferenceCategory,
  type SharedMenu,
} from '@roamenu/contracts';
import { dietaryLabel, dietaryLabels } from '@roamenu/shared-utils/dietary-labels';

export type { MenuItemBounds, SharedMenu };
export type MenuPreference = FoodPreference;

/** A dish as the app shows it: the API item plus the user's preferences it matches. */
export type MenuItem = ApiMenuItem & { matchedPreferences: string[] };

export type MenuScanResult = Omit<ApiMenuScanResult, 'items'> & {
  items: MenuItem[];
  code?: string;
  error?: string;
  limit?: number;
};

const sectionLabels: Record<string, Record<string, string>> = {
  all: { en: 'All', es: 'Todo', pt: 'Tudo', nl: 'Alles' },
  starters: { en: 'Starters', es: 'Entrantes', pt: 'Entradas', nl: 'Voorgerechten' },
  mains: { en: 'Main courses', es: 'Platos principales', pt: 'Pratos principais', nl: 'Hoofdgerechten' },
  desserts: { en: 'Desserts', es: 'Postres', pt: 'Sobremesas', nl: 'Desserts' },
  drinks: { en: 'Drinks', es: 'Bebidas', pt: 'Bebidas', nl: 'Dranken' },
  breakfast: { en: 'Breakfast', es: 'Desayuno', pt: 'Pequeno-almoço', nl: 'Ontbijt' },
  salads: { en: 'Salads', es: 'Ensaladas', pt: 'Saladas', nl: 'Salades' },
  sides: { en: 'Sides', es: 'Guarniciones', pt: 'Acompanhamentos', nl: 'Bijgerechten' },
};

const sectionAliases: Record<string, string> = {
  all: 'all',
  todo: 'all',
  tudo: 'all',
  alles: 'all',
  starter: 'starters',
  starters: 'starters',
  entrantes: 'starters',
  entradas: 'starters',
  voorgerechten: 'starters',
  main: 'mains',
  mains: 'mains',
  'main courses': 'mains',
  'platos principales': 'mains',
  'pratos principais': 'mains',
  hoofdgerechten: 'mains',
  dessert: 'desserts',
  desserts: 'desserts',
  postres: 'desserts',
  sobremesas: 'desserts',
  drink: 'drinks',
  drinks: 'drinks',
  bebidas: 'drinks',
  dranken: 'drinks',
  breakfast: 'breakfast',
  desayuno: 'breakfast',
  'pequeno-almoço': 'breakfast',
  ontbijt: 'breakfast',
  salad: 'salads',
  salads: 'salads',
  ensaladas: 'salads',
  saladas: 'salads',
  salades: 'salads',
  side: 'sides',
  sides: 'sides',
  guarniciones: 'sides',
  acompanhamentos: 'sides',
  bijgerechten: 'sides',
};

export function translateMenuSection(section: string, language: string): string {
  const canonical = sectionAliases[section.trim().toLocaleLowerCase().replace(/\s+/g, ' ')];
  return canonical ? (sectionLabels[canonical][language] ?? sectionLabels[canonical].en) : section;
}

export function normalisePreferenceLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function comparableText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Shows tagged dishes' allergens in the app's language; dishes scanned before tags keep the AI's wording. */
export function localiseAllergens(items: MenuItem[], language: string): MenuItem[] {
  return items.map((item) =>
    item.tags ? { ...item, allergens: displayDietaryTags(item.tags).map((tag) => dietaryLabel(tag, language)) } : item,
  );
}

// Other English words people type for a category, so they count as choosing it.
const categoryAliases: Record<string, PreferenceCategory> = {
  egg: 'eggs',
  nut: 'nuts',
  'tree nuts': 'nuts',
  peanut: 'peanuts',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  soya: 'soy',
  sulfites: 'sulphites',
  crustaceans: 'shellfish',
  molluscs: 'shellfish',
  mollusks: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
};

// Every name of every category, in every language, so a typed "seafood" or "marisco" is that category.
const categoryByName = new Map<string, PreferenceCategory>([
  ...Object.entries(categoryAliases),
  ...Object.values(dietaryLabels).flatMap((labels) =>
    (Object.keys(preferenceCategories) as PreferenceCategory[]).map(
      (category) => [comparableText(labels[category]), category] as const,
    ),
  ),
  ...(Object.keys(preferenceCategories) as PreferenceCategory[]).map((category) => [category, category] as const),
]);

const categoryIdPrefix = 'category:';

/** A preference for one of the fixed categories. Its label is the code, so it reads the same in every language. */
export function categoryPreference(category: PreferenceCategory): MenuPreference {
  return { id: `${categoryIdPrefix}${category}`, label: category };
}

/** The category a preference stands for: one chosen as a category, or typed text that names one. */
export function preferenceCategoryOf(preference: MenuPreference): PreferenceCategory | null {
  const fromId = preference.id.startsWith(categoryIdPrefix) ? preference.id.slice(categoryIdPrefix.length) : null;
  if (isPreferenceCategory(fromId)) return fromId;
  return categoryByName.get(comparableText(preference.label)) ?? null;
}

/** How a preference is shown, such as in "Matches:": a category by its name in `language`. */
export function preferenceDisplayName(preference: MenuPreference, language: string): string {
  const category = preferenceCategoryOf(preference);
  return category ? dietaryLabel(category, language) : preference.label;
}

// Words that stand for a category in a dish's text, for dishes scanned before tags existed.
function categoryWords(category: PreferenceCategory, language: string): string[] {
  const keys = [category, ...preferenceCategories[category]];
  const names = keys.flatMap((key) => [dietaryLabel(key, language), dietaryLabel(key, 'en')]);
  const aliases = Object.entries(categoryAliases).flatMap(([alias, target]) => (target === category ? [alias] : []));
  return [...new Set([...names, ...aliases].map(comparableText))];
}

/**
 * Marks the dishes each preference matches. A category matches a dish's tags; typed text, and
 * categories on dishes scanned before tags, match the dish's names, description and allergens.
 */
export function applyPreferenceMatches(items: MenuItem[], preferences: MenuPreference[], language = 'en'): MenuItem[] {
  return items.map((item) => {
    const searchableText = comparableText(
      [item.originalName, item.translatedName, item.description, ...item.allergens].join(' '),
    );
    const matchedPreferences = preferences
      .filter((preference) => {
        const category = preferenceCategoryOf(preference);
        if (!category) return searchableText.includes(comparableText(preference.label));
        if (item.tags) return preferenceCategories[category].some((tag) => item.tags?.includes(tag));
        return categoryWords(category, language).some((word) => searchableText.includes(word));
      })
      .map((preference) => preferenceDisplayName(preference, language));
    return { ...item, matchedPreferences };
  });
}

export function menuItemKey(item: Pick<MenuItem, 'originalName' | 'translatedName' | 'priceMinor'>): string {
  return [item.originalName, item.translatedName, item.priceMinor ?? '']
    .map((value) => comparableText(String(value)))
    .join('|');
}

export type MergedScanPage = {
  sections: string[];
  items: MenuItem[];
  pageItems: MenuItem[];
};

// Each scanned page numbers its sections from 0, so page items are remapped onto the merged section list.
export function mergeScanPage(
  current: { sections: string[]; items: MenuItem[] },
  page: { sections: string[]; items: MenuItem[] },
  pageNumber: number,
): MergedScanPage {
  const sections = [...current.sections];
  const sectionIndexes = page.sections.map((section) => {
    const key = comparableText(section);
    const existingIndex = sections.findIndex((candidate) => comparableText(candidate) === key);
    if (existingIndex >= 0) return existingIndex;
    sections.push(section);
    return sections.length - 1;
  });
  const pageItems = page.items.map((item) => ({
    ...item,
    section:
      item.section !== null && item.section >= 0 && item.section < sectionIndexes.length
        ? sectionIndexes[item.section]
        : null,
  }));
  const isAdditionalPage = current.items.length > 0;
  const seenKeys = new Set(current.items.map(menuItemKey));
  const newItems = pageItems
    .filter((item) => {
      const key = menuItemKey(item);
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    })
    .map((item, index) => (isAdditionalPage ? { ...item, id: `${item.id}-page-${pageNumber}-${index}` } : item));
  return { sections, items: [...current.items, ...newItems], pageItems };
}

// Shared with the website's shared-menu page.
export { formatMenuPrice } from '@roamenu/contracts';

/** Turns the comma-separated preference field into preferences, ignoring empty entries. */
export function parsePreferenceInput(input: string, idPrefix = `preference-${Date.now()}`): MenuPreference[] {
  return input
    .split(/[,，、،]/)
    .map(normalisePreferenceLabel)
    .filter(Boolean)
    .map((label, index) => ({ id: `${idPrefix}-${index}`, label }));
}

/** The typed preferences for the text field; categories are shown as choices instead. */
export function formatPreferenceInput(preferences: MenuPreference[]): string {
  return preferences
    .filter((preference) => !preferenceCategoryOf(preference))
    .map((preference) => preference.label)
    .join(', ');
}

/** The categories among `preferences`, including typed text that names one. */
export function selectedCategories(preferences: MenuPreference[]): PreferenceCategory[] {
  return [...new Set(preferences.flatMap((preference) => preferenceCategoryOf(preference) ?? []))];
}

/**
 * Preferences from the chosen categories and the text field. Typed text that names a category
 * becomes that category, so "seafood" also highlights fish.
 */
export function buildPreferences(categories: PreferenceCategory[], input: string): MenuPreference[] {
  const typed = parsePreferenceInput(input);
  const chosen = new Set([...categories, ...selectedCategories(typed)]);
  const order = Object.keys(preferenceCategories) as PreferenceCategory[];
  const seen = new Set<string>();
  const free = typed.filter((preference) => {
    const key = comparableText(preference.label);
    if (preferenceCategoryOf(preference) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...order.filter((category) => chosen.has(category)).map(categoryPreference), ...free];
}

// Widens each item's label box on the menu image so translated names fit,
// without running into the next item to the right or below.
function overlayBounds(item: MenuItem, items: MenuItem[]): MenuItemBounds | null {
  if (!item.bounds) return null;
  const { x, y, width, height } = item.bounds;
  const otherBounds = items.flatMap((candidate) =>
    candidate.id === item.id || !candidate.bounds ? [] : [candidate.bounds],
  );
  const rightLimit = Math.min(
    1,
    ...otherBounds
      .filter((candidate) => candidate.x > x && candidate.y < y + height && candidate.y + candidate.height > y)
      .map((candidate) => candidate.x),
  );
  const bottomLimit = Math.min(
    1,
    ...otherBounds
      .filter((candidate) => candidate.y > y && candidate.x < x + width && candidate.x + candidate.width > x)
      .map((candidate) => candidate.y),
  );
  const textLength = item.translatedName.length;
  const desiredWidth = Math.min(0.9, Math.max(width, 0.02 + Math.min(textLength, 48) * 0.018));
  const availableWidth = Math.max(width, rightLimit - x);
  const availableHeight = Math.max(height, bottomLimit - y);
  return {
    x,
    y,
    width: Math.min(desiredWidth, availableWidth, 1 - x),
    height: Math.min(height, availableHeight, 1 - y),
  };
}

export function positionItemsForOverlay(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    const bounds = overlayBounds(item, items);
    return bounds ? { ...item, bounds } : item;
  });
}

/** Steps through the progress messages, then cycles the last three while a long scan continues. */
export function scanStatusMessage(messages: readonly string[], index: number): string {
  if (index < messages.length) return messages[index];
  const cycleStart = Math.max(0, messages.length - 3);
  return messages[cycleStart + ((index - messages.length) % (messages.length - cycleStart))];
}
