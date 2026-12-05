import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callAiForJson } from "../src/services/ai-json-call";
import { newAiCallMetrics, recordAiCall } from "../src/services/ai-usage";
import { createMenuTranslator, type MenuTranslator } from "../src/services/menu-translator";
import { scanMenuPage, type ScanPage } from "../src/services/restaurant-scan";
import { syncTranslations } from "../src/services/restaurant-translations";
import { createMenu, createRestaurant, saveMenuDraft } from "../src/services/restaurant-store";

// Roamenu Biz scans and syncs log how many AI calls they made, to which model, and how many tokens they
// used, like the guest app's scans (menu_scan_completed).

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const gemini = { provider: "gemini" as const, apiKey: "test", model: "gemini-test" };
const openai = { provider: "openai" as const, apiKey: "test", model: "gpt-test" };
const call = { name: "test_call", prompt: "Say {}", schema: { type: "object" }, maxOutputTokens: 100, timeoutMs: 5_000 };

function answer(body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
}

/** The logged events named `event`, parsed. */
function logged(spy: ReturnType<typeof vi.spyOn>, event: string): Array<Record<string, unknown>> {
  return spy.mock.calls
    .map(([line]) => (typeof line === "string" ? (JSON.parse(line) as Record<string, unknown>) : {}))
    .filter((entry) => entry.event === event);
}

describe("AI call totals", () => {
  it("add up the tokens of every call, from Gemini and OpenAI", async () => {
    const metrics = newAiCallMetrics();
    answer({ candidates: [{ content: { parts: [{ text: "{}" }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 125 } });
    await callAiForJson(gemini, { ...call, metrics });
    answer({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 } });
    await callAiForJson(openai, { ...call, metrics });
    await callAiForJson(openai, { ...call, metrics });
    expect(metrics).toEqual({ calls: 3, inputTokens: 200, outputTokens: 40, totalTokens: 245, models: ["gemini:gemini-test", "openai:gpt-test"] });
  });

  it("count a call whose answer has no token counts, adding no tokens", () => {
    const metrics = newAiCallMetrics();
    recordAiCall(metrics, gemini, undefined);
    recordAiCall(metrics, gemini, { inputTokens: 7, outputTokens: 3 });
    expect(metrics).toMatchObject({ calls: 2, inputTokens: 7, outputTokens: 3, totalTokens: 10 });
  });

  it("are passed through the translator to every call", async () => {
    const metrics = newAiCallMetrics();
    answer({ candidates: [{ content: { parts: [{ text: '{"entries":[]}' }] } }], usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 5, totalTokenCount: 35 } });
    await createMenuTranslator(gemini)({ sourceLanguage: "es", targetLanguage: "en", entries: [{ id: "a", kind: "dish", name: "Pan", description: "" }], metrics });
    expect(metrics).toMatchObject({ calls: 1, totalTokens: 35 });
  });
});

describe("Roamenu Biz logs", () => {
  async function menu() {
    const userId = `google-${randomUUID()}`;
    const { restaurant, access } = await createRestaurant(userId, { name: "Casa", sourceLanguage: "es", guestLanguages: ["en", "de"] });
    const created = await createMenu(restaurant.id, { name: "Carta" });
    return { userId, restaurant, access, menuId: created.id };
  }

  it("give a sync's time, calls, models and tokens", async () => {
    const { userId, restaurant, access, menuId } = await menu();
    await saveMenuDraft(restaurant.id, menuId, { sections: [], items: [{ id: "i1", sectionId: null, number: null, priceMinor: 500, name: "Pan", description: "", tags: [] }] });
    const translator: MenuTranslator = async (request) => {
      recordAiCall(request.metrics, gemini, { inputTokens: 40, outputTokens: 10, totalTokens: 50 });
      return Object.fromEntries(request.entries.map((entry) => [entry.id, { name: `${request.targetLanguage}:${entry.name}`, description: "", pronunciation: null }]));
    };
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await syncTranslations({ userId, access, restaurant, menuId, translator, requestId: "request-1" });
    // Two languages, one call each (the menu name and the dish go together).
    expect(logged(info, "menu_translation_completed")[0]).toMatchObject({
      requestId: "request-1",
      calls: 2,
      inputTokens: 80,
      outputTokens: 20,
      totalTokens: 100,
      models: ["gemini:gemini-test"],
      elapsedMs: expect.any(Number),
    });
  });

  it("give a scan's calls and tokens to the request that asked", async () => {
    const { userId, restaurant, access, menuId } = await menu();
    const metrics = newAiCallMetrics();
    const scanPage: ScanPage = async (input) => {
      recordAiCall(input.metrics, gemini, { inputTokens: 1_000, outputTokens: 400, totalTokens: 1_400 });
      expect(input.requestId).toBe("request-2");
      return { sourceLanguage: "Spanish", currency: "EUR", currencyEvidence: "€", sections: [], items: [] };
    };
    await scanMenuPage({ userId, access, restaurant, menuId, image: { mimeType: "image/jpeg", dataBase64: "" }, uploadId: null, mode: "replace", deadline: Date.now() + 60_000, scanPage, requestId: "request-2", metrics });
    expect(metrics).toMatchObject({ calls: 1, totalTokens: 1_400 });
  });
});
