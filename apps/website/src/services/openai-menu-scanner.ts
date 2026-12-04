import { dietaryTagsJsonSchema, menuPrompt, normaliseMenuPayload, type MenuScanInput, type MenuScanResult, type MenuScanner, type MenuScanUsage, MenuScannerConfigurationError, MenuScannerOutputLimitError, MenuScannerProviderError } from "./menu-scanner";
import { logDebug } from "@/lib/observability";
import { getMenuScanConfig } from "./menu-scan-config";

const defaultOpenAiModel = "gpt-5.6-luna";
const defaultRequestTimeoutMilliseconds = 180_000;
const defaultImageDetail = "low";

function openAiMenuResponseJsonSchema(includeBounds: boolean) {
  const required = ["number", "priceMinor", "originalName", "translatedName", "pronunciation", "description", "tags", "section", "isSetMenu", "hasPhoto", "photoQuery", ...(includeBounds ? ["bounds"] : [])];
  const properties = {
    isSetMenu: { type: "boolean" },
    hasPhoto: { type: "boolean" },
    photoQuery: { type: "string" },
    number: { anyOf: [{ type: "string" }, { type: "null" }] },
    priceMinor: { anyOf: [{ type: "integer" }, { type: "null" }] },
    originalName: { type: "string" }, translatedName: { type: "string" }, pronunciation: { anyOf: [{ type: "string" }, { type: "null" }] }, description: { type: "string" }, tags: dietaryTagsJsonSchema, section: { anyOf: [{ type: "integer" }, { type: "null" }] },
    ...(includeBounds ? { bounds: { type: "object", additionalProperties: false, required: ["x", "y", "width", "height"], properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } } } } : {}),
  };
  return {
    type: "object", additionalProperties: false, required: ["sourceLanguage", "currency", "currencyEvidence", "sections", "items"],
    properties: {
      sourceLanguage: { type: "string" }, currency: { anyOf: [{ type: "string" }, { type: "null" }] }, currencyEvidence: { anyOf: [{ type: "string" }, { type: "null" }], description: "The exact visible currency symbol or ISO code next to a price, or null when no currency mark/code is visible." }, sections: { type: "array", items: { type: "object", additionalProperties: false, required: ["originalName", "translatedName"], properties: { originalName: { type: "string" }, translatedName: { type: "string" } } } },
      items: { type: "array", items: { type: "object", additionalProperties: false, required, properties } },
    },
  } as const;
}

type OpenAiResponse = { choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }>; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };

export function createOpenAiMenuScanner(apiKey: string | undefined, model = defaultOpenAiModel): MenuScanner {
  if (!apiKey) throw new MenuScannerConfigurationError("OPENAI_API_KEY is not configured");
  const scanner: MenuScanner = {
    async scan(input: MenuScanInput): Promise<MenuScanResult> {
      const imageBoundsEnabled = getMenuScanConfig().imageBoundsEnabled;
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(input.timeoutMs ?? openAiMenuTimeoutMilliseconds()),
        body: JSON.stringify({
          model,
          messages: [{
            role: "user",
            content: [
              { type: "text", text: `${menuPrompt(input.language, imageBoundsEnabled, input.textHint)} For this OpenAI response, use object items. ${imageBoundsEnabled ? "Include the bounds field." : "Do not include the bounds field."} Do not use arrays for menu items. Exhaustively process the entire menu image: extract and translate every single dish and menu item that is visible. Do not summarize, sample, merge, skip, or truncate items. Continue until all visible sections and dishes have been included, even when the menu contains 30 or more items. The number of output items must match the number of distinct visible dishes.` },
              { type: "image_url", image_url: { url: `data:${input.mimeType};base64,${input.dataBase64}`, detail: imageDetail() } },
            ],
          }],
          response_format: {
            type: "json_schema",
            json_schema: { name: "menu_scan", strict: true, schema: openAiMenuResponseJsonSchema(imageBoundsEnabled) },
          },
          ...(isGpt5Model(model) ? { max_completion_tokens: getMenuScanConfig().maxOutputTokens } : { max_tokens: getMenuScanConfig().maxOutputTokens, temperature: 0.1 }),
        }),
      });
      if (!response.ok) throw new MenuScannerProviderError(response.status, await providerErrorDetail(response));
      const body = await response.json() as OpenAiResponse;
      scanner.usage = { inputTokens: body.usage?.prompt_tokens, outputTokens: body.usage?.completion_tokens, totalTokens: body.usage?.total_tokens } satisfies MenuScanUsage;
      if (body.choices?.[0]?.finish_reason === "length") throw new MenuScannerOutputLimitError();
      const text = body.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("OpenAI returned no menu data");
      logDebug("openai_menu_provider_response", { model, responseText: text, usage: scanner.usage });
      return normaliseMenuPayload(JSON.parse(text) as unknown, input.language);
    },
  };
  return scanner;
}

function isGpt5Model(model: string): boolean {
  return model.toLowerCase().startsWith("gpt-5");
}

export function openAiMenuTimeoutMilliseconds(): number {
  const configuredTimeout = Number(process.env.OPENAI_SCAN_TIMEOUT_MS);
  return Number.isInteger(configuredTimeout) && configuredTimeout >= 5_000 && configuredTimeout <= 180_000
    ? configuredTimeout
    : defaultRequestTimeoutMilliseconds;
}

function imageDetail(): "low" | "high" {
  return process.env.OPENAI_IMAGE_DETAIL === "high" ? "high" : defaultImageDetail;
}

async function providerErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const body = await response.json() as unknown;
    if (!isRecord(body) || !isRecord(body.error)) return undefined;
    const error = body.error;
    const parts = [error.type, error.code, error.param].filter((value): value is string => typeof value === "string");
    return parts.length > 0 ? parts.join("/") : undefined;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
