import { menuScanLanguageNames } from '@roamenu/contracts';
import {
  languageOptions,
  matchLanguage,
  supportedLanguages,
  type SharedLanguage,
  type SharedLanguageOption,
} from '@roamenu/shared-utils/translations';

// Languages the website can translate scan results into (every app language). Others scan in English.
export const scanLanguages: ReadonlySet<string> = new Set<string>(supportedLanguages);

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
  de: 'de-DE',
  fr: 'fr-FR',
  it: 'it-IT',
  pl: 'pl-PL',
  ru: 'ru-RU',
  cs: 'cs-CZ',
  el: 'el-GR',
  bg: 'bg-BG',
  hr: 'hr-HR',
  sr: 'sr-RS',
  sl: 'sl-SI',
  lv: 'lv-LV',
  et: 'et-EE',
  ca: 'ca-ES',
  ar: 'ar-SA',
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
  return matchLanguage(locale) ?? 'en';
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

const searchable = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();

/** Languages whose own name, English name or code contains the query, ignoring case and accents. */
export function filterLanguageOptions(options: SharedLanguageOption[], query: string): SharedLanguageOption[] {
  const needle = searchable(query.trim());
  if (!needle) return options;
  return options.filter((option) =>
    [option.label, menuScanLanguageNames[option.code], option.code].some((name) => searchable(name).includes(needle)),
  );
}
