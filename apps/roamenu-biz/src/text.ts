import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import type { PasswordFormProblem } from '@roamenu/shared-utils/auth-form';
import type { ApiFailure } from './api';
import { en, type TextKey, type Translation } from './i18n/en';
import { es } from './i18n/es';
import { pt } from './i18n/pt';
import { nl } from './i18n/nl';
import { uk } from './i18n/uk';
import { ro } from './i18n/ro';
import { lt } from './i18n/lt';
import { sv } from './i18n/sv';
import { fi } from './i18n/fi';
import { nb } from './i18n/nb';
import { da } from './i18n/da';
import { tr } from './i18n/tr';
import { sk } from './i18n/sk';
import { hu } from './i18n/hu';
import { de } from './i18n/de';
import { fr } from './i18n/fr';
import { it } from './i18n/it';
import { pl } from './i18n/pl';
import { ru } from './i18n/ru';
import { cs } from './i18n/cs';
import { el } from './i18n/el';
import { bg } from './i18n/bg';
import { hr } from './i18n/hr';
import { sr } from './i18n/sr';
import { sl } from './i18n/sl';
import { lv } from './i18n/lv';
import { et } from './i18n/et';
import { ca } from './i18n/ca';
import { ar } from './i18n/ar';
import { zhCN } from './i18n/zh-CN';
import { ja } from './i18n/ja';
import { ko } from './i18n/ko';

// Roamenu Biz interface text in every app language. The language is the owner's own (src/language.ts),
// not the menu's: menus are translated for guests separately. Placeholders such as {date} are filled in by format().

export type { TextKey };

export const translations: Record<SharedLanguage, Translation> = {
  en,
  es,
  pt,
  nl,
  uk,
  ro,
  lt,
  sv,
  fi,
  nb,
  da,
  tr,
  sk,
  hu,
  de,
  fr,
  it,
  pl,
  ru,
  cs,
  el,
  bg,
  hr,
  sr,
  sl,
  lv,
  et,
  ca,
  ar,
  'zh-CN': zhCN,
  ja,
  ko,
};

let currentLanguage: SharedLanguage = 'en';

/**
 * The text in the current language. One object that changes in place, so screens read `text.save` as
 * before; the app re-renders everything when the language changes (App.tsx).
 */
export const text: Record<TextKey, string> = { ...en };

export function setTextLanguage(language: SharedLanguage): void {
  currentLanguage = language;
  Object.assign(text, en, translations[language]);
}

export function textLanguage(): SharedLanguage {
  return currentLanguage;
}

/** The text in another language, for things not meant for the owner, such as the printed QR card. */
export function textFor(language: string): Record<TextKey, string> {
  return { ...en, ...(translations[language as SharedLanguage] ?? {}) };
}

export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function formProblemMessage(problem: PasswordFormProblem): string {
  return text[problem];
}

/** The message for a failed request, from its `code`; numbers such as `limit` are filled in. */
export function errorMessage(failure: Pick<ApiFailure, 'code' | 'limit' | 'needed' | 'remaining'>): string {
  const template = (text as Record<string, string | undefined>)[`error_${failure.code}`] ?? text.error_default;
  return format(template, {
    limit: failure.limit ?? '',
    needed: failure.needed ?? '',
    remaining: failure.remaining ?? '',
  });
}

export function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(currentLanguage, { day: 'numeric', month: 'long', year: 'numeric' });
}
