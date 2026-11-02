import { menuScanLanguageNames, type MenuScanLanguage } from "@/lib/language";
import { logDebug } from "@/lib/observability";
import { getMenuScanConfig } from "./menu-scan-config";

export type MenuScanInput = { mimeType: string; dataBase64: string; language: MenuScanLanguage };
export type MenuScanUsage = { inputTokens?: number; outputTokens?: number; totalTokens?: number };
export type MenuScanItem = {
  id: string;
  number: string | null;
  priceInPence: number | null;
  originalName: string;
  translatedName: string;
  pronunciation: string | null;
  description: string;
  allergens: string[];
  section: number | null;
};
export type MenuScanResult = { sourceLanguage: string; currency: string | null; sections: string[]; items: MenuScanItem[] };

export class MenuScannerConfigurationError extends Error {}
export class MenuScannerProviderError extends Error {
  constructor(readonly status: number, detail?: string) { super(detail ? `Menu scanner provider returned HTTP ${status}: ${detail}` : `Menu scanner provider returned HTTP ${status}`); }
}

export type MenuScanner = {
  scan(input: MenuScanInput): Promise<MenuScanResult>;
  usage?: MenuScanUsage;
};

type GeminiResponse = { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number } };

const defaultGeminiMenuTimeoutMilliseconds = 120_000;

export function geminiMenuTimeoutMilliseconds(): number {
  const configuredTimeout = Number(process.env.GEMINI_MENU_SCAN_TIMEOUT_MS);
  return Number.isInteger(configuredTimeout) && configuredTimeout >= 5_000 && configuredTimeout <= 120_000
    ? configuredTimeout
    : defaultGeminiMenuTimeoutMilliseconds;
}

export function createGeminiMenuScanner(apiKey: string | undefined, model = "gemini-3.5-flash-lite"): MenuScanner {
  if (!apiKey) throw new MenuScannerConfigurationError("GEMINI_API_KEY is not configured");
  const scanner: MenuScanner = {
    async scan(input: MenuScanInput): Promise<MenuScanResult> {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(geminiMenuTimeoutMilliseconds()),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: menuPrompt(input.language) }, { inline_data: { mime_type: input.mimeType, data: input.dataBase64 } }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: menuResponseJsonSchema, maxOutputTokens: getMenuScanConfig().maxOutputTokens, temperature: 0.1 },
        }),
      });
      if (!response.ok) throw new MenuScannerProviderError(response.status);
      const body = await response.json() as GeminiResponse;
      scanner.usage = {
        inputTokens: body.usageMetadata?.promptTokenCount,
        outputTokens: body.usageMetadata?.candidatesTokenCount,
        totalTokens: body.usageMetadata?.totalTokenCount,
      };
      const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
      if (!text) throw new Error("Gemini returned no menu data");
      logDebug("gemini_menu_provider_response", { model, responseText: text, usage: scanner.usage });
      return normaliseMenuPayload(JSON.parse(text) as unknown);
    },
  };
  return scanner;
}

export const menuResponseJsonSchema = {
  type: "object", additionalProperties: false, required: ["sourceLanguage", "currency", "sections", "items"],
  properties: {
    currency: { type: ["string", "null"] },
    sourceLanguage: { type: "string" },
    sections: { type: "array", maxItems: 24, items: { type: "string" } },
    items: { type: "array", items: { type: "array", minItems: 7, maxItems: 8, items: { type: ["array", "integer", "string", "null"] } } },
  },
} as const;

export function menuPrompt(language: MenuScanLanguage): string {
  return `Analyse this restaurant menu and return JSON only. The target language is ${menuScanLanguageNames[language]}. The translatedName, description, allergens, and every value in sections MUST be written in ${menuScanLanguageNames[language]}, even when the source menu uses another language. Do not leave translated fields in English or copy the original name into translatedName unless the dish name is genuinely the same in ${menuScanLanguageNames[language]}. Preserve original dish names exactly where legible in originalName. Identify the menu currency from its visible symbol or code and return its ISO 4217 code, such as EUR, GBP, USD, or JPY. Do not infer currency from the user's location. Group dishes under visible menu headings such as Starters, Main courses, Desserts, or Drinks. Return each translated heading once in the sections array, and use its zero-based index as the eighth item value. Use null for the eighth value when no heading is visible. Each item must be an eight-value array in this exact order: [printed number or null, price in integer minor units or null, original name, translated name, pronunciation or null, one-line description, likely allergens array, section index or null]. Use null when a number or price is not visible. If an allergen or description is inferred from common dish knowledge rather than visible text, still include it but be conservative. Return {"sourceLanguage":"...","currency":"EUR","sections":["Starters"],"items":[[null,null,"...","...",null,"...",[],0]]}.`;
}

export function normaliseMenuPayload(value: unknown): MenuScanResult {
  const record = isRecord(value) ? value : {};
  const rawItems = Array.isArray(record.items) ? record.items : [];
  return {
    sourceLanguage: typeof record.sourceLanguage === "string" ? record.sourceLanguage : "Unknown",
    currency: normaliseCurrency(record.currency),
    sections: Array.isArray(record.sections)
      ? record.sections.filter((section): section is string => typeof section === "string").map((section) => section.trim()).filter(Boolean).slice(0, 24)
      : [],
    items: rawItems.map((item, index) => {
      if (Array.isArray(item)) return normaliseMenuTuple(item, index);
      const entry = isRecord(item) ? item : {};
      return {
        id: `menu-item-${index}`,
        number: typeof entry.number === "string" ? entry.number : null,
        priceInPence: typeof entry.priceInPence === "number" && Number.isSafeInteger(entry.priceInPence) && entry.priceInPence >= 0 ? entry.priceInPence : null,
        originalName: text(entry.originalName),
        translatedName: text(entry.translatedName),
        pronunciation: typeof entry.pronunciation === "string" ? entry.pronunciation : null,
        description: text(entry.description),
        allergens: Array.isArray(entry.allergens) ? entry.allergens.filter((allergen): allergen is string => typeof allergen === "string").slice(0, 12) : [],
        section: normaliseSection(entry.section),
      };
    }).filter((item) => item.originalName.length > 0 && item.translatedName.length > 0),
  };
}

function normaliseMenuTuple(item: unknown[], index: number): MenuScanItem {
  return {
    id: `menu-item-${index}`,
    number: typeof item[0] === "string" ? item[0] : null,
    priceInPence: typeof item[1] === "number" && Number.isSafeInteger(item[1]) && item[1] >= 0 ? item[1] : null,
    originalName: text(item[2]),
    translatedName: text(item[3]),
    pronunciation: typeof item[4] === "string" ? item[4] : null,
    description: text(item[5]),
    allergens: Array.isArray(item[6]) ? item[6].filter((allergen): allergen is string => typeof allergen === "string").slice(0, 12) : [],
    section: normaliseSection(item[7]),
  };
}

function normaliseSection(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 24 ? value : null;
}

function normaliseCurrency(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const currency = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

function text(value: unknown): string { return typeof value === "string" ? value.trim() : ""; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }