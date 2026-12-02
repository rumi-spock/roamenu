import type { AiScanProviderConfig } from "./ai-scan-provider";
import {
  geminiMenuTimeoutMilliseconds,
  MenuScannerOutputLimitError,
  type MenuScanInput,
  type MenuScanner,
  type MenuScanResult,
  type MenuScanUsage,
} from "./menu-scanner";
import { openAiMenuTimeoutMilliseconds } from "./openai-menu-scanner";

/** A fallback attempt needs at least this much time left to be worth starting. */
export const minimumFallbackMilliseconds = 20_000;

export type ScanAttemptFailure = { provider: AiScanProviderConfig; error: unknown; elapsedMs: number };

export type FallbackScanOutcome = {
  result: MenuScanResult;
  provider: AiScanProviderConfig;
  usage: MenuScanUsage | undefined;
  /** Providers tried before the one that succeeded. */
  failures: ScanAttemptFailure[];
};

export class AllProvidersFailedError extends Error {
  constructor(readonly failures: ScanAttemptFailure[]) {
    super(`Menu scan failed with ${failures.map((failure) => failure.provider.provider).join(", ")}`);
    this.name = "AllProvidersFailedError";
  }

  /** The error from the last provider tried, which decides the response. */
  get lastError(): unknown {
    return this.failures.at(-1)?.error;
  }
}

type Options = {
  /** Time (from Date.now()) by which every attempt must have finished. */
  deadline: number;
  createScanner: (provider: AiScanProviderConfig) => MenuScanner;
  onAttemptFailed?: (failure: ScanAttemptFailure) => void;
  now?: () => number;
};

/** True when a provider request was stopped by its timeout (fetch rejects with a `TimeoutError`). */
export function isScanTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function providerTimeoutMilliseconds(provider: AiScanProviderConfig): number {
  return provider.provider === "openai" ? openAiMenuTimeoutMilliseconds() : geminiMenuTimeoutMilliseconds();
}

/**
 * Scans with each provider in turn until one succeeds or time runs out. A menu too large for
 * the output budget is not retried: the other provider has the same budget.
 */
export async function scanWithFallback(
  providers: AiScanProviderConfig[],
  input: Omit<MenuScanInput, "timeoutMs">,
  { deadline, createScanner, onAttemptFailed, now = Date.now }: Options,
): Promise<FallbackScanOutcome> {
  const failures: ScanAttemptFailure[] = [];
  for (const [index, provider] of providers.entries()) {
    const remaining = deadline - now();
    if (index > 0 && remaining < minimumFallbackMilliseconds) break;
    const startedAt = now();
    try {
      const scanner = createScanner(provider);
      const timeoutMs = Math.max(1, Math.min(providerTimeoutMilliseconds(provider), remaining));
      const result = await scanner.scan({ ...input, timeoutMs });
      return { result, provider, usage: scanner.usage, failures };
    } catch (error) {
      const failure = { provider, error, elapsedMs: now() - startedAt };
      failures.push(failure);
      onAttemptFailed?.(failure);
      if (error instanceof MenuScannerOutputLimitError) break;
    }
  }
  throw new AllProvidersFailedError(failures);
}
