import type { SharedLanguage } from '../translations';
import { devOnlyKeys, en, type TextKey, type Translation } from './en';
import { es } from './es';
import { pt } from './pt';
import { nl } from './nl';
import { uk } from './uk';
import { ro } from './ro';
import { lt } from './lt';
import { sv } from './sv';
import { fi } from './fi';
import { nb } from './nb';
import { da } from './da';
import { tr } from './tr';
import { sk } from './sk';
import { hu } from './hu';
import { de } from './de';
import { fr } from './fr';
import { it } from './it';
import { pl } from './pl';
import { ru } from './ru';
import { cs } from './cs';
import { el } from './el';
import { bg } from './bg';
import { hr } from './hr';
import { sr } from './sr';
import { sl } from './sl';
import { lv } from './lv';
import { et } from './et';
import { ca } from './ca';
import { ar } from './ar';
import { zhCN } from './zh-CN';
import { ja } from './ja';
import { ko } from './ko';

// Roamenu Biz interface text in every app language, shared by the Biz app and the website's owner
// pages. English is the base; every other file has every key except the development-only ones, with
// the same {placeholders} (apps/roamenu-biz/tests/i18n.test.ts checks).

export { devOnlyKeys, en };
export type { TextKey, Translation };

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

/** The text in a language, with English for anything missing (development-only keys). */
export function bizTextFor(language: string): Record<TextKey, string> {
  return { ...en, ...(translations[language as SharedLanguage] ?? {}) };
}

export function formatText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
