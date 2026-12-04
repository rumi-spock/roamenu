import { describe, expect, it } from 'vitest';
import { languageOptions } from '@roamenu/shared-utils/translations';
import {
  filterLanguageOptions,
  getScanLanguage,
  getSpeechLocale,
  isSupportedLanguage,
  matchDeviceLanguage,
} from '../src/locale';
import {
  formatPreferenceInput,
  parsePreferenceInput,
  positionItemsForOverlay,
  scanStatusMessage,
  type MenuItem,
} from '../src/menu-domain';
import { createSavedScan, parseSavedScan, savedScanPageCount, savedScanVersion, toSavedItems } from '../src/saved-scan';

const item = (overrides: Partial<MenuItem> = {}): MenuItem => ({
  id: 'soup',
  number: null,
  priceMinor: 650,
  originalName: 'Sopa del día',
  translatedName: 'Soup of the day',
  pronunciation: null,
  description: '',
  allergens: [],
  section: 0,
  bounds: null,
  matchedPreferences: [],
  ...overrides,
});

describe('saved scans', () => {
  it('upgrades a version 1 scan with a single top-level image', () => {
    const legacy = JSON.stringify({
      sourceLanguage: 'es',
      currency: 'EUR',
      sections: ['Entrantes'],
      items: [toSavedItems([item()])[0]],
      shareId: null,
      imageUri: 'file:///cache/menu.jpg',
      imageAspectRatio: 0.75,
      pageCount: 1,
    });
    const scan = parseSavedScan(legacy);
    expect(scan).toMatchObject({ version: savedScanVersion, sourceLanguage: 'es', currency: 'EUR' });
    expect(scan?.pages).toEqual([{ imageUri: 'file:///cache/menu.jpg', imageAspectRatio: 0.75, items: scan?.items }]);
    expect(savedScanPageCount(scan!)).toBe(1);
  });

  it('keeps multi-page scans and repairs missing item fields', () => {
    const stored = JSON.stringify({
      sourceLanguage: 'nl',
      currency: null,
      sections: ['Soepen', 3],
      items: [{ originalName: 'Erwtensoep' }, { translatedName: 'no original name' }],
      shareId: 'share-1',
      pages: [
        { imageUri: 'file:///a.jpg', imageAspectRatio: 1.2, items: [] },
        { imageUri: 'file:///b.jpg', imageAspectRatio: 0, items: [] },
        { imageAspectRatio: 1 },
      ],
    });
    const scan = parseSavedScan(stored);
    expect(scan?.sections).toEqual(['Soepen']);
    expect(scan?.items).toEqual([
      {
        id: 'saved-0',
        number: null,
        priceMinor: null,
        originalName: 'Erwtensoep',
        translatedName: 'Erwtensoep',
        pronunciation: null,
        description: '',
        allergens: [],
        section: null,
        bounds: null,
      },
    ]);
    expect(scan?.pages.map((page) => [page.imageUri, page.imageAspectRatio])).toEqual([
      ['file:///a.jpg', 1.2],
      ['file:///b.jpg', 1],
    ]);
    expect(savedScanPageCount(scan!)).toBe(2);
  });

  it('reads the price saved under its old name by version 2', () => {
    const { priceMinor: price, ...rest } = toSavedItems([item()])[0];
    const scan = parseSavedScan(JSON.stringify({ version: 2, items: [{ ...rest, priceInPence: price }], pages: [] }));
    expect(scan?.items[0]).toMatchObject({ priceMinor: 650 });
    expect(scan?.items[0]).not.toHaveProperty('priceInPence');
  });

  it('keeps the set-menu marker', () => {
    const items = [
      { originalName: 'Menu du jour', translatedName: 'Set lunch', isSetMenu: true, hasPhoto: true },
      { originalName: 'Soupe', translatedName: 'Soup', isSetMenu: 'yes' },
    ];
    const scan = parseSavedScan(JSON.stringify({ version: 3, items, pages: [] }));
    expect(scan?.items[0].isSetMenu).toBe(true);
    expect(scan?.items[0].hasPhoto).toBe(true);
    expect(scan?.items[1]).not.toHaveProperty('isSetMenu');
  });

  it('keeps the photo search phrase, which older scans lack', () => {
    const items = [
      { originalName: 'Diavola', translatedName: 'Diavola', photoQuery: 'pizza diavola salame' },
      { originalName: 'Regina', translatedName: 'Regina' },
    ];
    const scan = parseSavedScan(JSON.stringify({ version: 3, items, pages: [] }));
    expect(scan?.items[0].photoQuery).toBe('pizza diavola salame');
    expect(scan?.items[1]).not.toHaveProperty('photoQuery');
  });

  it('ignores missing, corrupt, or empty scans', () => {
    expect(parseSavedScan(null)).toBeNull();
    expect(parseSavedScan('{not json')).toBeNull();
    expect(parseSavedScan(JSON.stringify({ items: [] }))).toBeNull();
    expect(parseSavedScan(JSON.stringify([1, 2]))).toBeNull();
  });

  it('round-trips a scan it created, without preference matches', () => {
    const items = [item({ matchedPreferences: ['nuts'] })];
    const scan = createSavedScan({
      sourceLanguage: 'es',
      currency: 'EUR',
      sections: [],
      items: toSavedItems(items),
      shareId: null,
      pages: [],
    });
    expect(scan.items[0]).not.toHaveProperty('matchedPreferences');
    expect(parseSavedScan(JSON.stringify(scan))).toEqual(scan);
    expect(savedScanPageCount(scan)).toBe(1);
  });
});

describe('preferences', () => {
  it('splits, tidies, and drops empty entries', () => {
    expect(parsePreferenceInput(' nuts,, shell   fish ,dairy ', 'p')).toEqual([
      { id: 'p-0', label: 'nuts' },
      { id: 'p-1', label: 'shell fish' },
      { id: 'p-2', label: 'dairy' },
    ]);
    expect(parsePreferenceInput(' , ')).toEqual([]);
    expect(formatPreferenceInput(parsePreferenceInput('garlic, coriander', 'p'))).toBe('garlic, coriander');
    // Categories are shown as choices, not in the text field.
    expect(formatPreferenceInput(parsePreferenceInput('nuts, garlic', 'p'))).toBe('garlic');
    expect(parsePreferenceInput('大蒜、香菜', 'p').map((preference) => preference.label)).toEqual(['大蒜', '香菜']);
  });
});

describe('language search', () => {
  const codes = (query: string) => filterLanguageOptions(languageOptions, query).map((option) => option.code);
  it('finds languages by their own name, English name or code, ignoring accents', () => {
    expect(codes('deutsch')).toEqual(['de']);
    expect(codes('German')).toEqual(['de']);
    expect(codes('espanol')).toEqual(['es']);
    expect(codes('catal')).toEqual(['ca']);
    expect(codes('')).toHaveLength(languageOptions.length);
    expect(codes('klingon')).toEqual([]);
  });
});

describe('languages', () => {
  it('matches device locales to app languages', () => {
    expect(matchDeviceLanguage('pt_BR')).toBe('pt');
    expect(matchDeviceLanguage('zh-Hant-TW')).toBe('zh-CN');
    expect(matchDeviceLanguage('zh-CN')).toBe('zh-CN');
    expect(matchDeviceLanguage('no-NO')).toBe('nb');
    expect(matchDeviceLanguage('tr-TR')).toBe('tr');
    expect(matchDeviceLanguage('sk_SK')).toBe('sk');
    expect(matchDeviceLanguage('hu-HU')).toBe('hu');
    expect(matchDeviceLanguage('de-DE')).toBe('de');
    expect(matchDeviceLanguage('sr-Latn-RS')).toBe('sr');
    expect(matchDeviceLanguage('ca-ES')).toBe('ca');
    expect(matchDeviceLanguage('ar-AE')).toBe('ar');
    expect(matchDeviceLanguage('eu-ES')).toBe('en');
    expect(matchDeviceLanguage('')).toBe('en');
  });

  it('chooses speech voices and scan languages', () => {
    expect(getSpeechLocale('pt')).toBe('pt-PT');
    expect(getSpeechLocale('ja')).toBe('ja-JP');
    expect(getSpeechLocale('eu')).toBe('eu');
    expect(getSpeechLocale('ca')).toBe('ca-ES');
    expect(getScanLanguage('ko')).toBe('ko');
    expect(getScanLanguage('hu')).toBe('hu');
    expect(getSpeechLocale('sk')).toBe('sk-SK');
    expect(getSpeechLocale('tr')).toBe('tr-TR');
    expect(getScanLanguage('ja')).toBe('ja');
    expect(getScanLanguage('gl')).toBe('en');
    expect(getScanLanguage('de')).toBe('de');
    expect(isSupportedLanguage('nb')).toBe(true);
    expect(isSupportedLanguage('eu')).toBe(false);
  });
});

describe('menu image overlay', () => {
  it('widens labels for long names but stops at the next item', () => {
    const left = item({
      id: 'left',
      translatedName: 'A very long translated dish name',
      bounds: { x: 0.1, y: 0.1, width: 0.1, height: 0.05 },
    });
    const right = item({ id: 'right', bounds: { x: 0.4, y: 0.1, width: 0.2, height: 0.05 } });
    const [positionedLeft, positionedRight] = positionItemsForOverlay([left, right]);
    expect(positionedLeft.bounds?.width).toBeCloseTo(0.3);
    expect(positionedRight.bounds?.x).toBe(0.4);
    expect(positionItemsForOverlay([item()])[0].bounds).toBeNull();
  });
});

describe('scan progress', () => {
  it('shows each message once, then cycles the last three', () => {
    const messages = ['a', 'b', 'c', 'd', 'e'];
    expect([0, 4, 5, 6, 7, 8].map((index) => scanStatusMessage(messages, index))).toEqual([
      'a',
      'e',
      'c',
      'd',
      'e',
      'c',
    ]);
  });
});
