import type { MenuScanLanguage, MenuScanResult } from "@roamenu/contracts";
import { menuScanLanguageNames } from "@/lib/language";
import type { AiScanProviderConfig } from "@/services/ai-scan-provider";
import { callAiForJson } from "@/services/ai-json-call";

// The scan prompt asks for translated section headings, but on long menus the AI sometimes copies
// the printed heading (for example 热菜篇 on an English scan). This finds headings still written in
// a script the target language doesn't use and translates just those in one small text request.

/** Identifies the prompt and schema in logs. Change it whenever headingRepairPrompt() or the schema changes. */
export const headingRepairPromptVersion = "2026-12-04.1";

type Script = "Latin" | "Cyrillic" | "Greek" | "Arabic" | "Han" | "Hiragana" | "Katakana" | "Hangul";

const scriptPatterns: Record<Script, RegExp> = {
  Latin: /\p{Script=Latin}/u,
  Cyrillic: /\p{Script=Cyrillic}/u,
  Greek: /\p{Script=Greek}/u,
  Arabic: /\p{Script=Arabic}/u,
  Han: /\p{Script=Han}/u,
  Hiragana: /\p{Script=Hiragana}/u,
  Katakana: /\p{Script=Katakana}/u,
  Hangul: /\p{Script=Hangul}/u,
};

const nonLatinScripts: Partial<Record<MenuScanLanguage, Script[]>> = {
  uk: ["Cyrillic"],
  ru: ["Cyrillic"],
  bg: ["Cyrillic"],
  el: ["Greek"],
  ar: ["Arabic"],
  "zh-CN": ["Han"],
  ja: ["Han", "Hiragana", "Katakana"],
  ko: ["Hangul"],
};

/** The scripts a reader of the language reads natively. Every other language here uses Latin letters. */
function scriptsOf(language: MenuScanLanguage): Script[] {
  return nonLatinScripts[language] ?? ["Latin"];
}

/**
 * True when the text has a letter in a script the language doesn't use. Digits, punctuation and
 * marks shared by several scripts (Script=Common or Inherited) never count.
 */
export function hasForeignScript(text: string, language: MenuScanLanguage): boolean {
  const allowed = scriptsOf(language).map((script) => scriptPatterns[script]);
  for (const character of text) {
    if (!/\p{L}/u.test(character) || /[\p{Script=Common}\p{Script=Inherited}]/u.test(character)) continue;
    if (!allowed.some((pattern) => pattern.test(character))) return true;
  }
  return false;
}

/** Indexes of the headings that still need translating into the language. */
export function untranslatedSectionIndexes(sections: readonly string[], language: MenuScanLanguage): number[] {
  return sections.flatMap((section, index) => (hasForeignScript(section, language) ? [index] : []));
}

/** Translates headings; returns one entry per input, or null for any the AI didn't answer. */
export type HeadingTranslator = (headings: string[], language: MenuScanLanguage) => Promise<(string | null)[]>;

/**
 * Replaces untranslated headings with translations. Keeps the scan's own heading when the
 * translation is missing, empty, or still in the wrong script. Returns the same object when
 * nothing needed repairing.
 */
export async function repairSectionHeadings(result: MenuScanResult, language: MenuScanLanguage, translate: HeadingTranslator): Promise<{ result: MenuScanResult; repaired: number }> {
  const indexes = untranslatedSectionIndexes(result.sections, language);
  if (indexes.length === 0) return { result, repaired: 0 };
  const translations = await translate(indexes.map((index) => result.sections[index]), language);
  const sections = [...result.sections];
  let repaired = 0;
  indexes.forEach((sectionIndex, position) => {
    const translation = translations[position]?.trim();
    if (!translation || hasForeignScript(translation, language)) return;
    sections[sectionIndex] = translation.slice(0, 120);
    repaired += 1;
  });
  return repaired === 0 ? { result, repaired } : { result: { ...result, sections }, repaired };
}

export function headingRepairPrompt(headings: readonly string[], language: MenuScanLanguage): string {
  const target = menuScanLanguageNames[language];
  const input = headings.map((name, index) => ({ index, name }));
  return `These are section headings from a restaurant menu, such as Starters, Hot dishes or Drinks. Translate each heading into ${target}, written in the script ${target} readers read natively. Translate the meaning; keep a dish or place name only when ${target} speakers know it by that name, written in ${target} script. Return JSON only: one entry for every input heading, with the same index.
Headings:
${JSON.stringify(input)}`;
}

const headingRepairSchema = {
  type: "object",
  additionalProperties: false,
  required: ["headings"],
  properties: {
    headings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["index", "name"],
        properties: { index: { type: "integer" }, name: { type: "string" } },
      },
    },
  },
} as const;

/** Reads the AI's answer into one translation (or null) per heading, by index. */
export function normaliseHeadingRepairPayload(value: unknown, count: number): (string | null)[] {
  const translations: (string | null)[] = Array.from({ length: count }, () => null);
  const entries = value && typeof value === "object" && Array.isArray((value as { headings?: unknown }).headings)
    ? (value as { headings: unknown[] }).headings
    : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const { index, name } = entry as Record<string, unknown>;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= count) continue;
    if (typeof name === "string" && name.trim() && translations[index] === null) translations[index] = name.trim();
  }
  return translations;
}

/** A heading translator using the provider that made the scan. */
export function createHeadingTranslator(provider: AiScanProviderConfig, timeoutMs: number): HeadingTranslator {
  return async (headings, language) => {
    const answer = await callAiForJson(provider, {
      name: "menu_heading_repair",
      prompt: headingRepairPrompt(headings, language),
      schema: headingRepairSchema,
      maxOutputTokens: 2_048,
      timeoutMs,
    });
    return normaliseHeadingRepairPayload(answer, headings.length);
  };
}
