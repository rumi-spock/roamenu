export type AiScanProvider = "gemini" | "openai";
export type AiScanProviderConfig = {
  provider: AiScanProvider;
  model: string;
  apiKey: string;
};

export class AiScanConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiScanConfigurationError";
  }
}

let nextProviderIndex = 0;

/**
 * The configured providers, in the order to try them for one scan. When both are configured,
 * scans alternate which one goes first; the other is the fallback.
 */
export function orderAiScanProviders(): AiScanProviderConfig[] {
  const providers = getConfiguredProviders();
  if (providers.length === 0) {
    throw new AiScanConfigurationError("No AI scan provider is enabled and configured");
  }
  const first = nextProviderIndex % providers.length;
  nextProviderIndex = (nextProviderIndex + 1) % providers.length;
  return [...providers.slice(first), ...providers.slice(0, first)];
}

export function resetAiScanProviderSelection(): void {
  nextProviderIndex = 0;
}

function getConfiguredProviders(): AiScanProviderConfig[] {
  const providers: AiScanProviderConfig[] = [];
  if (isEnabled(process.env.GEMINI_ENABLED, process.env.GEMINI_API_KEY)) {
    providers.push({
      provider: "gemini",
      model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      apiKey: process.env.GEMINI_API_KEY as string,
    });
  }
  if (isEnabled(process.env.OPENAI_ENABLED, process.env.OPENAI_API_KEY)) {
    providers.push({
      provider: "openai",
      model: process.env.OPENAI_MODEL ?? "gpt-5.6-luna",
      apiKey: process.env.OPENAI_API_KEY as string,
    });
  }
  return providers;
}

function isEnabled(flag: string | undefined, apiKey: string | undefined): boolean {
  if (!apiKey) return false;
  return flag !== "0" && flag !== "false";
}
