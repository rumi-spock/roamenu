import { describe, expect, it } from 'vitest';
import {
  applyPreferenceMatches,
  buildPreferences,
  categoryPreference,
  formatMenuPrice,
  formatPreferenceInput,
  localiseAllergens,
  preferenceCategoryOf,
  selectedCategories,
  mergeScanPage,
  translateMenuSection,
  type MenuItem,
} from '../src/menu-domain';
import { dishImageSearchUrl, dishPhotoQuery, preferenceCategories, type PreferenceCategory } from '@roamenu/contracts';
import { dietaryLabels } from '@roamenu/shared-utils/dietary-labels';
import { extractSharedMenuId } from '../src/shared-menu-link';

const item: MenuItem = {
  id: 'pasta-1',
  number: '1',
  priceMinor: 1250,
  originalName: 'Pasta ai funghi',
  translatedName: 'Mushroom pasta',
  pronunciation: null,
  description: 'Pasta with mushrooms',
  allergens: ['milk'],
  section: 0,
  matchedPreferences: [],
};

describe('menu domain', () => {
  it('translates known section aliases and falls back to the original label', () => {
    expect(translateMenuSection('  main   courses ', 'es')).toBe('Platos principales');
    expect(translateMenuSection("Chef's choice", 'es')).toBe("Chef's choice");
  });

  it('matches typed preferences against names, descriptions, and allergens', () => {
    const [matched] = applyPreferenceMatches(
      [item],
      [
        { id: 'garlic', label: 'garlic' },
        { id: 'mushroom', label: 'mushroom' },
      ],
    );
    expect(matched.matchedPreferences).toEqual(['mushroom']);
  });

  it('matches a category against the tags of every dish it covers', () => {
    const dishes = [
      {
        ...item,
        id: 'bass',
        translatedName: 'Grilled sea bass',
        description: '',
        allergens: [],
        tags: ['fish' as const],
      },
      {
        ...item,
        id: 'mussels',
        translatedName: 'Mussels',
        description: '',
        allergens: [],
        tags: ['molluscs' as const],
      },
      { ...item, id: 'salad', translatedName: 'Seafood-free salad', description: '', allergens: [], tags: [] },
    ];
    const matches = applyPreferenceMatches(dishes, [categoryPreference('seafood')], 'es');
    expect(matches.map((dish) => dish.matchedPreferences)).toEqual([['Pescado y marisco'], ['Pescado y marisco'], []]);
  });

  it('treats typed text that names a category as that category, in any language', () => {
    const bass = { ...item, translatedName: 'Lubina', description: '', allergens: [], tags: ['fish' as const] };
    expect(applyPreferenceMatches([bass], [{ id: 'p-0', label: 'Seafood' }])[0].matchedPreferences).toEqual([
      'Seafood',
    ]);
    expect(applyPreferenceMatches([bass], [{ id: 'p-0', label: 'marisco' }])[0].matchedPreferences).toEqual([]);
    expect(preferenceCategoryOf({ id: 'p-0', label: 'Meeresfrüchte' })).toBeNull();
    expect(preferenceCategoryOf({ id: 'p-0', label: 'Fisch und Meeresfrüchte' })).toBe('seafood');
    expect(preferenceCategoryOf({ id: 'p-0', label: 'milk' })).toBe('dairy');
  });

  it('falls back to words for dishes scanned before tags', () => {
    const [matched] = applyPreferenceMatches([item], [categoryPreference('dairy')]);
    expect(matched.matchedPreferences).toEqual(['Dairy']);
  });

  it('shows tagged allergens in the app language', () => {
    const [ham] = localiseAllergens([{ ...item, allergens: ['Jamón'], tags: ['meat', 'pork'] }], 'fr');
    expect(ham.allergens).toEqual(['Porc']);
    expect(localiseAllergens([item], 'fr')[0].allergens).toEqual(['milk']);
  });

  it('builds preferences from chosen categories and typed text', () => {
    const preferences = buildPreferences(['dairy'], 'seafood, garlic, Garlic, dairy');
    expect(preferences.map((preference) => preference.label)).toEqual(['seafood', 'dairy', 'garlic']);
    expect(selectedCategories(preferences)).toEqual(['seafood', 'dairy']);
    expect(formatPreferenceInput(preferences)).toBe('garlic');
  });

  it('gives no category name to two different categories', () => {
    const owner = new Map<string, PreferenceCategory>();
    for (const labels of Object.values(dietaryLabels)) {
      for (const category of Object.keys(preferenceCategories) as PreferenceCategory[]) {
        const name = labels[category].toLocaleLowerCase();
        expect(owner.get(name) ?? category, name).toBe(category);
        owner.set(name, category);
      }
    }
  });

  it("formats minor-unit prices using the currency's fraction digits", () => {
    expect(formatMenuPrice(1250, 'GBP', 'en-GB')).toBe('£12.50');
    expect(formatMenuPrice(1200, 'JPY', 'ja-JP')).toBe('￥1,200');
    expect(formatMenuPrice(8000, 'KRW', 'ko-KR')).toContain('8,000');
    expect(formatMenuPrice(1250, null, 'en-GB')).toBe('12.50');
    // Western digits even for Arabic readers, as printed on menus.
    expect(formatMenuPrice(1250, 'EUR', 'ar')).toMatch(/12[.,٫]50/);
    expect(formatMenuPrice(1250, null, 'ar')).toMatch(/^12[.,٫]50$/);
    // The AI's sourceLanguage is often a name rather than a tag.
    expect(formatMenuPrice(1200, 'JPY', 'Japanese')).toBe('¥1,200');
    expect(formatMenuPrice(1250, 'XYZ1', 'en')).toBe('XYZ1 1250');
  });

  it('extracts share IDs from native and browser links', () => {
    expect(extractSharedMenuId('roamenu://menu/share-123')).toBe('share-123');
    expect(extractSharedMenuId('https://roamenu.vercel.app/menu/share-123')).toBe('share-123');
    expect(extractSharedMenuId('not a URL')).toBeNull();
  });
});

describe('multi-page scans', () => {
  const dish = (id: string, name: string, section: number | null): MenuItem => ({
    ...item,
    id,
    originalName: name,
    translatedName: name,
    section,
    bounds: null,
    matchedPreferences: [],
  });
  const empty = { sections: [], items: [] };

  it("maps each page's sections onto the merged section list", () => {
    const first = mergeScanPage(
      empty,
      { sections: ['Starters', 'Mains'], items: [dish('a', 'Soup', 0), dish('b', 'Steak', 1)] },
      1,
    );
    const second = mergeScanPage(
      first,
      { sections: ['Drinks', 'mains'], items: [dish('c', 'Beer', 0), dish('d', 'Fish', 1)] },
      2,
    );

    expect(second.sections).toEqual(['Starters', 'Mains', 'Drinks']);
    expect(second.items.map((entry) => [entry.originalName, second.sections[entry.section ?? -1]])).toEqual([
      ['Soup', 'Starters'],
      ['Steak', 'Mains'],
      ['Beer', 'Drinks'],
      ['Fish', 'Mains'],
    ]);
  });

  it('skips dishes already scanned while keeping every item for the page image', () => {
    const first = mergeScanPage(empty, { sections: ['Mains'], items: [dish('a', 'Steak', 0)] }, 1);
    const second = mergeScanPage(
      first,
      { sections: ['Mains'], items: [dish('b', 'Steak', 0), dish('c', 'Fish', 7)] },
      2,
    );

    expect(second.items.map((entry) => entry.originalName)).toEqual(['Steak', 'Fish']);
    expect(second.items[1]).toMatchObject({ id: 'c-page-2-0', section: null });
    expect(second.pageItems.map((entry) => entry.originalName)).toEqual(['Steak', 'Fish']);
  });

  it('keeps first-page IDs unchanged', () => {
    expect(mergeScanPage(empty, { sections: [], items: [dish('menu-item-0', 'Soup', null)] }, 1).items[0]?.id).toBe(
      'menu-item-0',
    );
  });
});

describe('dish photo links', () => {
  it("searches Google Images for the name as printed, with the page in the reader's language", () => {
    expect(dishImageSearchUrl('豚骨ラーメン', 'es')).toBe(
      'https://www.google.com/search?tbm=isch&q=%E8%B1%9A%E9%AA%A8%E3%83%A9%E3%83%BC%E3%83%A1%E3%83%B3&hl=es',
    );
    expect(dishImageSearchUrl(' Fish & chips ')).toBe('https://www.google.com/search?tbm=isch&q=Fish%20%26%20chips');
  });

  it("searches for the scan's photo phrase, or else the name with its section heading", () => {
    const sections = ['Pizzas', 'Drinks'];
    expect(
      dishPhotoQuery({ originalName: 'Diavola', photoQuery: ' pizza diavola salame ', section: 0 }, sections),
    ).toBe('pizza diavola salame');
    expect(dishPhotoQuery({ originalName: 'Diavola', section: 0 }, sections)).toBe('Diavola Pizzas');
    expect(dishPhotoQuery({ originalName: 'Diavola', photoQuery: '  ', section: 0 }, sections)).toBe('Diavola Pizzas');
    // No heading, an unknown index, or a heading the name already contains add nothing.
    expect(dishPhotoQuery({ originalName: 'Regina', section: null }, sections)).toBe('Regina');
    expect(dishPhotoQuery({ originalName: 'Regina', section: 7 }, sections)).toBe('Regina');
    expect(dishPhotoQuery({ originalName: 'Pizzas del día', section: 0 }, sections)).toBe('Pizzas del día');
  });
});
