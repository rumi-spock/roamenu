import { languageOptions, type SharedLanguage } from '@roamenu/shared-utils/translations';

// Languages the website can translate scan results into (every app language). Others scan in English.
export const scanLanguages: ReadonlySet<string> = new Set([
  'en',
  'es',
  'pt',
  'nl',
  'uk',
  'ro',
  'lt',
  'sv',
  'fi',
  'nb',
  'da',
  'tr',
  'sk',
  'hu',
  'zh-CN',
  'ja',
  'ko',
]);

export function getScanLanguage(language: string): string {
  return scanLanguages.has(language) ? language : 'en';
}

const speechLocales: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-PT',
  nl: 'nl-NL',
  uk: 'uk-UA',
  ro: 'ro-RO',
  lt: 'lt-LT',
  sv: 'sv-SE',
  fi: 'fi-FI',
  nb: 'nb-NO',
  da: 'da-DK',
  tr: 'tr-TR',
  sk: 'sk-SK',
  hu: 'hu-HU',
  'zh-CN': 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
};

/** The text-to-speech voice for a menu's language; unknown languages are passed through as given. */
export function getSpeechLocale(language: string): string {
  return speechLocales[language] ?? language;
}

/** Picks the closest supported app language for a device locale such as `pt_BR` or `zh-Hant-TW`. */
export function matchDeviceLanguage(locale: string | null | undefined): SharedLanguage {
  const normalised = (locale ?? '').replace(/_/g, '-').toLowerCase();
  if (!normalised) return 'en';
  const exact = languageOptions.find((option) => option.code.toLowerCase() === normalised);
  if (exact) return exact.code;
  const baseLanguage = normalised.split('-')[0];
  if (baseLanguage === 'zh') return 'zh-CN';
  if (baseLanguage === 'no' || baseLanguage === 'nn') return 'nb';
  return languageOptions.find((option) => option.code.toLowerCase() === baseLanguage)?.code ?? 'en';
}

export function getDeviceLanguage(): SharedLanguage {
  try {
    return matchDeviceLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'en';
  }
}

export function isSupportedLanguage(value: string | null | undefined): value is SharedLanguage {
  return languageOptions.some((option) => option.code === value);
}
