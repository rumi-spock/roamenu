export type MenuPreference = { id: string; label: string };
export type MenuItemBounds = { x: number; y: number; width: number; height: number };

export type MenuItem = {
  id: string;
  number: string | null;
  priceInPence: number | null;
  originalName: string;
  translatedName: string;
  pronunciation: string | null;
  description: string;
  allergens: string[];
  section: number | null;
  bounds: MenuItemBounds | null;
  matchedPreferences: string[];
};

export type MenuScanResult = {
  sourceLanguage: string;
  currency: string | null;
  currencyEvidence: string | null;
  sections: string[];
  items: MenuItem[];
  code?: string;
  error?: string;
  limit?: number;
};

export type SharedMenu = {
  sourceLanguage: string;
  currency: string | null;
  sections: string[];
  items: Omit<MenuItem, 'matchedPreferences'>[];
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

export function applyPreferenceMatches(items: MenuItem[], preferences: MenuPreference[]): MenuItem[] {
  return items.map((item) => {
    const searchableText = comparableText(
      [item.originalName, item.translatedName, item.description, ...item.allergens].join(' '),
    );
    const matchedPreferences = preferences
      .filter((preference) => searchableText.includes(comparableText(preference.label)))
      .map((preference) => preference.label);
    return { ...item, matchedPreferences };
  });
}

export function menuItemKey(item: Pick<MenuItem, 'originalName' | 'translatedName' | 'priceInPence'>): string {
  return [item.originalName, item.translatedName, item.priceInPence ?? '']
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

export function formatMenuPrice(priceInMinorUnits: number, currency: string | null, language: string): string {
  if (!currency || currency === '__UNKNOWN__') {
    try {
      return new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
        priceInMinorUnits / 100,
      );
    } catch {
      return (priceInMinorUnits / 100).toFixed(2);
    }
  }
  try {
    const formatter = new Intl.NumberFormat(language, { style: 'currency', currency });
    const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
    return formatter.format(priceInMinorUnits / 10 ** fractionDigits);
  } catch {
    return `${currency} ${priceInMinorUnits}`;
  }
}

/** Turns the comma-separated preference field into preferences, ignoring empty entries. */
export function parsePreferenceInput(input: string, idPrefix = `preference-${Date.now()}`): MenuPreference[] {
  return input
    .split(',')
    .map(normalisePreferenceLabel)
    .filter(Boolean)
    .map((label, index) => ({ id: `${idPrefix}-${index}`, label }));
}

export function formatPreferenceInput(preferences: MenuPreference[]): string {
  return preferences.map((preference) => preference.label).join(', ');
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
