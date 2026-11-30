export const supportedLanguages = ["en", "es", "pt", "nl", "fr", "it"] as const;

export type Language = (typeof supportedLanguages)[number];

export const menuScanLanguages = ["en", "es", "pt", "nl", "uk", "ro", "lt", "sv", "fi", "nb", "da", "zh-CN", "ja", "ko"] as const;
export type MenuScanLanguage = (typeof menuScanLanguages)[number];

export const languageNames: Record<Language, string> = {
  en: "English",
  es: "Español",
  pt: "Português",
  nl: "Nederlands",
  fr: "Français",
  it: "Italiano",
};

export const menuScanLanguageNames: Record<MenuScanLanguage, string> = {
  en: "English", es: "Spanish", pt: "Portuguese", nl: "Dutch", uk: "Ukrainian", ro: "Romanian", lt: "Lithuanian", sv: "Swedish", fi: "Finnish", nb: "Norwegian", da: "Danish", "zh-CN": "Simplified Chinese", ja: "Japanese", ko: "Korean",
};

export function isMenuScanLanguage(value: string | null | undefined): value is MenuScanLanguage {
  return value !== null && value !== undefined && menuScanLanguages.includes(value as MenuScanLanguage);
}

export const languageFlags: Record<Language, string> = {
  en: "🇬🇧",
  es: "🇪🇸",
  pt: "🇵🇹",
  nl: "🇳🇱",
  fr: "🇫🇷",
  it: "🇮🇹",
};

export const languageLocaleMap: Record<Language, string> = {
  en: "en-GB",
  es: "es-ES",
  pt: "pt-PT",
  nl: "nl-NL",
  fr: "fr-FR",
  it: "it-IT",
};

export function isLanguage(value: string | null | undefined): value is Language {
  return value !== null && value !== undefined && supportedLanguages.includes(value as Language);
}

export function languageFromLocale(locale: string | undefined): Language {
  const prefix = locale?.toLowerCase().split("-")[0].split("_")[0];
  return isLanguage(prefix) ? prefix : "en";
}