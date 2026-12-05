import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import type { PasswordFormProblem } from '@roamenu/shared-utils/auth-form';
import type { ApiFailure } from './api';
import { en, translations, formatText, type TextKey } from '@roamenu/shared-utils/biz-text';

// Roamenu Biz interface text (packages/shared-utils/src/biz-text). The language is the owner's own (src/language.ts),
// not the menu's: menus are translated for guests separately. Placeholders such as {date} are filled in by format().

export type { TextKey };

export { translations };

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

export const format = formatText;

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
