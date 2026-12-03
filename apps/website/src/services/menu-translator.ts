import type { EntryTranslation, MenuEntryKind, MenuScanLanguage } from "@roamenu/contracts";
import { menuScanLanguageNames } from "@/lib/language";
import { logDebug } from "@/lib/observability";
import type { AiScanProviderConfig } from "@/services/ai-scan-provider";
import { MenuScannerOutputLimitError, MenuScannerProviderError } from "@/services/menu-scanner";

// Roamenu Biz translations: text only, from the owner's corrected menu into one guest language at a time.

/** Identifies the prompt and schema in logs. Change it whenever translationPrompt() or the schema changes. */
export const translationPromptVersion = "2026-12-03.1";

export type TranslationEntry = { id: string; kind: MenuEntryKind; name: string; description: string };
export type TranslateRequest = {
  sourceLanguage: MenuScanLanguage;
  targetLanguage: MenuScanLanguage;
  entries: TranslationEntry[];
  timeoutMs?: number;
};
/** Returns translations by entry ID. Entries the AI skipped are missing; the next sync retries them. */
export type MenuTranslator = (request: TranslateRequest) => Promise<Record<string, EntryTranslation>>;

const defaultTimeoutMilliseconds = 90_000;
const maxOutputTokens = 16_384;

export function translationPrompt(request: TranslateRequest): string {
  const source = menuScanLanguageNames[request.sourceLanguage];
  const target = menuScanLanguageNames[request.targetLanguage];
  const input = request.entries.map(({ id, kind, name, description }) => ({ id, kind, name, description }));
  return `You translate a restaurant's menu for its guests, from ${source} into ${target}. The restaurant wrote and checked the ${source} text, so stay faithful to it. Return JSON only: one entry for every input entry, with the same id.
- kind "dish": name is what a ${target} reader should see for this dish. Translate descriptive names. Keep a dish's own name when ${target} speakers know it by that name (for example sushi, paella, tiramisu), written in the ${target} script if it uses another one.
- kind "heading" (a menu section such as Starters) and kind "menu" (the menu's name such as Lunch or Drinks): translate the name.
- description: the input description translated into ${target}; an empty string when the input description is empty. Never add ingredients, allergens, prices or claims that the input doesn't make.
- pronunciation: for dishes only, a simple guide to saying the ${source} name aloud, written for a ${target} reader in the writing system they read naturally (Latin letters, Cyrillic, Greek, Arabic script, katakana, Hangul or Chinese characters) and spelled the way they would say it. null for headings and menus, and when the ${source} name is already easy for a ${target} reader to say.
Entries:
${JSON.stringify(input)}`;
}

const translationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["entries"],
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name", "description", "pronunciation"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          pronunciation: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
      },
    },
  },
} as const;

/** Keeps one well-formed translation per requested ID. */
export function normaliseTranslationPayload(value: unknown, ids: readonly string[]): Record<string, EntryTranslation> {
  const wanted = new Set(ids);
  const result: Record<string, EntryTranslation> = {};
  const entries = value && typeof value === "object" && Array.isArray((value as { entries?: unknown }).entries)
    ? (value as { entries: unknown[] }).entries
    : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const { id, name, description, pronunciation } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !wanted.has(id) || result[id] || typeof name !== "string" || !name.trim()) continue;
    result[id] = {
      name: name.trim().slice(0, 300),
      description: typeof description === "string" ? description.trim().slice(0, 2_000) : "",
      pronunciation: typeof pronunciation === "string" && pronunciation.trim() ? pronunciation.trim().slice(0, 300) : null,
    };
  }
  return result;
}

type GeminiResponse = { candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }> };
type OpenAiResponse = { choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }> };

/** A translator using one provider, the same Gemini and OpenAI settings as menu scans. */
export function createMenuTranslator(provider: AiScanProviderConfig): MenuTranslator {
  return async (request) => {
    const prompt = translationPrompt(request);
    const signal = AbortSignal.timeout(request.timeoutMs ?? defaultTimeoutMilliseconds);
    let text: string | undefined;
    if (provider.provider === "gemini") {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": provider.apiKey },
        signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: translationSchema, maxOutputTokens, temperature: 0.2 },
        }),
      });
      if (!response.ok) throw new MenuScannerProviderError(response.status);
      const body = await response.json() as GeminiResponse;
      if (body.candidates?.[0]?.finishReason === "MAX_TOKENS") throw new MenuScannerOutputLimitError();
      text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    } else {
      const gpt5 = provider.model.toLowerCase().startsWith("gpt-5");
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_schema", json_schema: { name: "menu_translation", strict: true, schema: translationSchema } },
          ...(gpt5 ? { max_completion_tokens: maxOutputTokens } : { max_tokens: maxOutputTokens, temperature: 0.2 }),
        }),
      });
      if (!response.ok) throw new MenuScannerProviderError(response.status);
      const body = await response.json() as OpenAiResponse;
      if (body.choices?.[0]?.finish_reason === "length") throw new MenuScannerOutputLimitError();
      text = body.choices?.[0]?.message?.content?.trim();
    }
    if (!text) throw new Error(`${provider.provider} returned no translation`);
    logDebug("menu_translation_provider_response", { provider: provider.provider, model: provider.model, responseText: text });
    return normaliseTranslationPayload(JSON.parse(text) as unknown, request.entries.map((entry) => entry.id));
  };
}
