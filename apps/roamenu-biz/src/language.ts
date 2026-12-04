import {
  matchLanguage,
  languageOptions,
  type SharedLanguage,
  type SharedLanguageOption,
} from '@roamenu/shared-utils/translations';
import * as SecureStore from 'expo-secure-store';
import { I18nManager, Platform } from 'react-native';

// The owner's interface language: their saved choice, otherwise the phone's language, otherwise English.
// It is not a menu language: menus are translated for guests separately.

const languageKey = 'roamenu-biz-language';

export function isSupportedLanguage(value: string | null | undefined): value is SharedLanguage {
  return languageOptions.some((option) => option.code === value);
}

/** The closest supported language to the phone's, such as `pt` for `pt_BR` or `zh-CN` for `zh-Hans-CN`. */
export function getDeviceLanguage(): SharedLanguage {
  try {
    return matchLanguage(Intl.DateTimeFormat().resolvedOptions().locale) ?? 'en';
  } catch {
    return 'en';
  }
}

export async function loadSavedLanguage(): Promise<SharedLanguage | null> {
  try {
    const saved = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(languageKey);
    return isSupportedLanguage(saved) ? saved : null;
  } catch {
    return null;
  }
}

export async function saveLanguage(language: SharedLanguage): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(languageKey, language);
}

export function isRtlLanguage(language: string): boolean {
  return language === 'ar';
}

/**
 * Stores the layout direction for the language. React Native reads it at launch, so a change only shows
 * after the app is reopened; returns true when that is needed. As in the Roamenu app.
 */
export function applyLayoutDirection(language: string): boolean {
  if (Platform.OS === 'web') return false;
  const rtl = isRtlLanguage(language);
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return I18nManager.isRTL !== rtl;
}

const searchable = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase();

/** Languages whose own name or code contains the query, ignoring case and accents. */
export function filterLanguages(
  query: string,
  options: SharedLanguageOption[] = languageOptions,
): SharedLanguageOption[] {
  const needle = searchable(query.trim());
  return needle
    ? options.filter((option) => [option.label, option.code].some((name) => searchable(name).includes(needle)))
    : options;
}
