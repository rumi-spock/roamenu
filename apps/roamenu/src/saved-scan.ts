import { readDietaryTags, readPriceMinor } from '@roamenu/contracts';
import type { MenuItem, MenuItemBounds } from './menu-domain';

// The most recent scan is kept on the device so it can be reopened later.
// Version 1 had no version field and stored the first page image at the top level.
// Version 2 called the price priceInPence; version 3 calls it priceMinor.
export const savedScanVersion = 3;

export type SavedMenuItem = Omit<MenuItem, 'matchedPreferences'>;
export type SavedScanPage = { imageUri: string; imageAspectRatio: number; items: SavedMenuItem[] };
export type SavedScan = {
  version: typeof savedScanVersion;
  sourceLanguage: string;
  currency: string | null;
  sections: string[];
  items: SavedMenuItem[];
  shareId: string | null;
  pages: SavedScanPage[];
};

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringOr = <T>(value: unknown, fallback: T): string | T => (typeof value === 'string' ? value : fallback);
const numberOr = <T>(value: unknown, fallback: T): number | T =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

function parseBounds(value: unknown): MenuItemBounds | null {
  if (!isRecord(value)) return null;
  const [x, y, width, height] = [value.x, value.y, value.width, value.height].map((entry) => numberOr(entry, null));
  return x === null || y === null || width === null || height === null ? null : { x, y, width, height };
}

function parseItem(value: unknown, index: number): SavedMenuItem | null {
  if (!isRecord(value) || typeof value.originalName !== 'string') return null;
  return {
    id: stringOr(value.id, `saved-${index}`),
    number: stringOr(value.number, null),
    priceMinor: readPriceMinor(value),
    originalName: value.originalName,
    translatedName: stringOr(value.translatedName, value.originalName),
    pronunciation: stringOr(value.pronunciation, null),
    description: stringOr(value.description, ''),
    allergens: strings(value.allergens),
    // Absent on scans saved before tags.
    ...(Array.isArray(value.tags) ? { tags: readDietaryTags(value.tags) } : {}),
    section: numberOr(value.section, null),
    bounds: parseBounds(value.bounds),
    ...(value.isSetMenu === true ? { isSetMenu: true } : {}),
    ...(value.hasPhoto === true ? { hasPhoto: true } : {}),
    // Absent on scans saved before photo phrases; the photo search then uses the name and section.
    ...(typeof value.photoQuery === 'string' && value.photoQuery ? { photoQuery: value.photoQuery } : {}),
  };
}

function parseItems(value: unknown): SavedMenuItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const item = parseItem(entry, index);
    return item ? [item] : [];
  });
}

function parsePage(value: unknown): SavedScanPage | null {
  if (!isRecord(value) || typeof value.imageUri !== 'string' || !value.imageUri) return null;
  const aspectRatio = numberOr(value.imageAspectRatio, 1);
  return {
    imageUri: value.imageUri,
    imageAspectRatio: aspectRatio > 0 ? aspectRatio : 1,
    items: parseItems(value.items),
  };
}

/** Reads a stored scan in either format. Returns null when there is nothing usable to restore. */
export function parseSavedScan(raw: string | null): SavedScan | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items = parseItems(value.items);
  if (items.length === 0) return null;
  let pages = Array.isArray(value.pages)
    ? value.pages.flatMap((entry) => {
        const page = parsePage(entry);
        return page ? [page] : [];
      })
    : [];
  // Version 1 scans saved before multi-page support kept a single image at the top level.
  if (pages.length === 0 && typeof value.imageUri === 'string' && value.imageUri) {
    pages = [{ imageUri: value.imageUri, imageAspectRatio: numberOr(value.imageAspectRatio, 1), items }];
  }
  return {
    version: savedScanVersion,
    sourceLanguage: stringOr(value.sourceLanguage, 'en') || 'en',
    currency: stringOr(value.currency, null),
    sections: strings(value.sections),
    items,
    shareId: stringOr(value.shareId, null),
    pages,
  };
}

export function toSavedItems(items: MenuItem[]): SavedMenuItem[] {
  return items.map(({ matchedPreferences: _matched, ...item }) => item);
}

export function createSavedScan(scan: Omit<SavedScan, 'version'>): SavedScan {
  return { version: savedScanVersion, ...scan };
}

/** Scans opened from a shared link have no page images but still count as one page. */
export function savedScanPageCount(scan: SavedScan): number {
  return Math.max(1, scan.pages.length);
}
