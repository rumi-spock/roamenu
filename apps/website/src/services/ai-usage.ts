import type { AiScanProviderConfig } from "@/services/ai-scan-provider";
import type { MenuScanUsage } from "@/services/menu-scanner";

// Totals of the AI calls one request makes (a scan of several pages, a sync of many languages), for its
// completion log: how many calls, to which provider and model, and how many tokens they used.

export type AiCallMetrics = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** `provider:model` of every call, without repeats. */
  models: string[];
};

export function newAiCallMetrics(): AiCallMetrics {
  return { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, models: [] };
}

/** Adds one successful call. Providers sometimes leave a count out; missing counts add nothing. */
export function recordAiCall(metrics: AiCallMetrics | undefined, provider: Pick<AiScanProviderConfig, "provider" | "model">, usage: MenuScanUsage | undefined): void {
  if (!metrics) return;
  metrics.calls += 1;
  metrics.inputTokens += usage?.inputTokens ?? 0;
  metrics.outputTokens += usage?.outputTokens ?? 0;
  metrics.totalTokens += usage?.totalTokens ?? (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
  const model = `${provider.provider}:${provider.model}`;
  if (!metrics.models.includes(model)) metrics.models.push(model);
}
