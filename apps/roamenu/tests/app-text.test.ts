import {
  appTextTranslations,
  englishAppText,
  formatAppText,
  getAppText,
  getScanProgressMessages,
  scanProgressMessages,
  type AppTextKey,
} from '@roamenu/shared-utils/app-text';
import { supportedLanguages } from '@roamenu/shared-utils/translations';
import { describe, expect, it } from 'vitest';

const keys = Object.keys(englishAppText) as AppTextKey[];
const placeholders = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();

describe('app text', () => {
  it.each(supportedLanguages.filter((language) => language !== 'en'))('translates every key into %s', (language) => {
    const translations = appTextTranslations[language];
    expect(keys.filter((key) => !translations[key]?.trim())).toEqual([]);
    for (const key of keys) expect(placeholders(translations[key]!), key).toEqual(placeholders(englishAppText[key]));
  });

  it('has progress messages for every language', () => {
    for (const language of supportedLanguages) expect(scanProgressMessages[language].length).toBeGreaterThan(3);
    expect(getScanProgressMessages('xx')).toBe(scanProgressMessages.en);
  });

  it('falls back to English for unknown languages', () => {
    expect(getAppText('xx')).toEqual(englishAppText);
  });

  it('lets downloaded packs replace known keys only', () => {
    const text = getAppText('ja', { scanMenu: 'スキャン', menuKicker: 'ignored', cancel: '', close: 42 });
    expect(text.scanMenu).toBe('スキャン');
    expect(text).not.toHaveProperty('menuKicker');
    expect(text.cancel).toBe(appTextTranslations.ja.cancel);
    expect(text.close).toBe(appTextTranslations.ja.close);
  });

  it('fills placeholders and leaves unknown ones alone', () => {
    expect(formatAppText(getAppText('es').pageOf, { page: 2, total: 3 })).toBe('Página 2 de 3');
    expect(formatAppText('Hello {name} {other}', { name: 'Ana' })).toBe('Hello Ana {other}');
  });
});
