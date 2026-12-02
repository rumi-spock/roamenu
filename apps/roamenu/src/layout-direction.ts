import { I18nManager, Platform } from 'react-native';

/** Languages written right to left. */
export function isRtlLanguage(language: string): boolean {
  return language === 'ar';
}

/**
 * Stores the layout direction for the app language. React Native reads it at launch, so a change
 * only shows after the app is reopened; returns true when that is needed. Forcing (rather than
 * only allowing) right-to-left makes Arabic work on any phone, and disallowing it keeps another
 * language left-to-right on an Arabic phone.
 */
export function applyLayoutDirection(language: string): boolean {
  if (Platform.OS === 'web') return false;
  const rtl = isRtlLanguage(language);
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return I18nManager.isRTL !== rtl;
}
