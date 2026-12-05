import { appLanguages } from '@roamenu/contracts';
import { describe, expect, it } from 'vitest';
import { interfaceLanguages } from '../app.config';
import { devOnlyKeys, en } from '@roamenu/shared-utils/biz-text';
import { errorMessage, format, setTextLanguage, text, textFor, translations } from '../src/text';

const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const translatedKeys = Object.keys(en).filter((key) => !(devOnlyKeys as readonly string[]).includes(key));

describe('Roamenu Biz interface languages', () => {
  it('cover every app language', () => {
    expect(Object.keys(translations).sort()).toEqual([...appLanguages].sort());
    // app.config.ts can't import the shared package, so it repeats the list.
    expect(interfaceLanguages).toEqual([...appLanguages]);
  });

  it('translate every string, keeping its placeholders', () => {
    for (const [language, translation] of Object.entries(translations)) {
      // English is the base: it also has the development-only strings.
      if (language === 'en') continue;
      expect(Object.keys(translation).sort(), language).toEqual([...translatedKeys].sort());
      for (const key of translatedKeys) {
        const value = (translation as Record<string, string>)[key] ?? '';
        expect(value.trim(), `${language}.${key}`).not.toBe('');
        expect(placeholders(value), `${language}.${key}`).toEqual(
          placeholders((en as Record<string, string>)[key] ?? ''),
        );
      }
    }
  });

  it('switch the shared text object, falling back to English for development-only strings', () => {
    setTextLanguage('de');
    expect(text.save).toBe('Speichern');
    expect(text.mockSignIn).toBe(en.mockSignIn);
    expect(errorMessage({ code: 'language_limit_reached', limit: 10 })).toBe('Dein Abo erlaubt 10 Sprachen für Gäste.');
    expect(errorMessage({ code: 'unknown' })).toBe(textFor('de').error_default);
    setTextLanguage('en');
    expect(text.save).toBe('Save');
  });

  it('give the printed QR card its text in any language', () => {
    expect(textFor('ja').qrCaption).toContain('メニュー');
    expect(textFor('xx').qrCaption).toBe(en.qrCaption);
    expect(format(textFor('fr').perMonth, { price: '4,99 €' })).toBe('4,99 € par mois');
  });
});
