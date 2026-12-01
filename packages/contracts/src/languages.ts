/** Interface languages of the mobile apps. */
export const appLanguages = [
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
] as const;
export type AppLanguage = (typeof appLanguages)[number];

/** Languages the menu scanner can translate into. Requests for anything else are scanned into English. */
export const menuScanLanguages = appLanguages;
export type MenuScanLanguage = (typeof menuScanLanguages)[number];

/** English names, used in the AI prompt. */
export const menuScanLanguageNames: Record<MenuScanLanguage, string> = {
  en: 'English',
  es: 'Spanish',
  pt: 'Portuguese',
  nl: 'Dutch',
  uk: 'Ukrainian',
  ro: 'Romanian',
  lt: 'Lithuanian',
  sv: 'Swedish',
  fi: 'Finnish',
  nb: 'Norwegian',
  da: 'Danish',
  tr: 'Turkish',
  sk: 'Slovak',
  hu: 'Hungarian',
  'zh-CN': 'Simplified Chinese',
  ja: 'Japanese',
  ko: 'Korean',
};

export function isMenuScanLanguage(value: string | null | undefined): value is MenuScanLanguage {
  return value !== null && value !== undefined && (menuScanLanguages as readonly string[]).includes(value);
}
