export const supportedLanguages = ["en", "es", "pt", "nl", "fr", "it"] as const;

export type Language = (typeof supportedLanguages)[number];

export { isMenuScanLanguage, menuScanLanguageNames, menuScanLanguages, type MenuScanLanguage } from "@roamenu/contracts";

export const languageNames: Record<Language, string> = {
  en: "English",
  es: "Español",
  pt: "Português",
  nl: "Nederlands",
  fr: "Français",
  it: "Italiano",
};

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