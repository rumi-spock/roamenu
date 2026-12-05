import { logDebug } from "@/lib/observability";
import type { AiScanProviderConfig } from "@/services/ai-scan-provider";
import { recordAiCall, type AiCallMetrics } from "@/services/ai-usage";
import { MenuScannerOutputLimitError, MenuScannerProviderError } from "@/services/menu-scanner";

// One text-only request to Gemini or OpenAI that must answer with JSON matching a strict schema.
// Used by Roamenu Biz translations and PDF menu grouping; image scans have their own scanners.

type GeminiResponse = {
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
};
type OpenAiResponse = {
  choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

export type AiJsonCall = {
  /** Names the schema for OpenAI and the response in debug logs. */
  name: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Totals for the request's completion log; this call's tokens are added once it answers. */
  metrics?: AiCallMetrics;
};

/** The parsed JSON answer. Throws MenuScannerProviderError, MenuScannerOutputLimitError, or on empty or invalid JSON. */
export async function callAiForJson(provider: AiScanProviderConfig, call: AiJsonCall): Promise<unknown> {
  const signal = AbortSignal.timeout(call.timeoutMs);
  let text: string | undefined;
  if (provider.provider === "gemini") {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": provider.apiKey },
      signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: call.prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: call.schema, maxOutputTokens: call.maxOutputTokens, temperature: 0.2 },
      }),
    });
    if (!response.ok) throw new MenuScannerProviderError(response.status);
    const body = await response.json() as GeminiResponse;
    if (body.candidates?.[0]?.finishReason === "MAX_TOKENS") throw new MenuScannerOutputLimitError();
    text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    recordAiCall(call.metrics, provider, {
      inputTokens: body.usageMetadata?.promptTokenCount,
      outputTokens: body.usageMetadata?.candidatesTokenCount,
      totalTokens: body.usageMetadata?.totalTokenCount,
    });
  } else {
    const gpt5 = provider.model.toLowerCase().startsWith("gpt-5");
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model: provider.model,
        messages: [{ role: "user", content: call.prompt }],
        response_format: { type: "json_schema", json_schema: { name: call.name, strict: true, schema: call.schema } },
        ...(gpt5 ? { max_completion_tokens: call.maxOutputTokens } : { max_tokens: call.maxOutputTokens, temperature: 0.2 }),
      }),
    });
    if (!response.ok) throw new MenuScannerProviderError(response.status);
    const body = await response.json() as OpenAiResponse;
    if (body.choices?.[0]?.finish_reason === "length") throw new MenuScannerOutputLimitError();
    text = body.choices?.[0]?.message?.content?.trim();
    recordAiCall(call.metrics, provider, { inputTokens: body.usage?.prompt_tokens, outputTokens: body.usage?.completion_tokens, totalTokens: body.usage?.total_tokens });
  }
  if (!text) throw new Error(`${provider.provider} returned no answer for ${call.name}`);
  logDebug(`${call.name}_provider_response`, { provider: provider.provider, model: provider.model, responseText: text });
  return JSON.parse(text) as unknown;
}
