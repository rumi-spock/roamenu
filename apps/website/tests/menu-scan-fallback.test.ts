import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { orderAiScanProviders, resetAiScanProviderSelection, type AiScanProviderConfig } from "../src/services/ai-scan-provider";
import { AllProvidersFailedError, isScanTimeout, minimumFallbackMilliseconds, scanWithFallback } from "../src/services/menu-scan-fallback";
import { MenuScannerOutputLimitError, MenuScannerProviderError, type MenuScanResult, type MenuScanner } from "../src/services/menu-scanner";

const gemini: AiScanProviderConfig = { provider: "gemini", model: "g", apiKey: "k" };
const openai: AiScanProviderConfig = { provider: "openai", model: "o", apiKey: "k" };
const input = { mimeType: "image/jpeg", dataBase64: "", language: "en" as const };
const result: MenuScanResult = { sourceLanguage: "Italian", currency: null, currencyEvidence: null, sections: [], items: [] };

/** Scanners that fail or succeed per provider, recording the timeout each was given. */
function fakeScanners(behaviour: Record<string, () => Promise<MenuScanResult>>) {
  const calls: Array<{ provider: string; timeoutMs: number | undefined }> = [];
  const createScanner = (provider: AiScanProviderConfig): MenuScanner => ({
    scan: async (scanInput) => {
      calls.push({ provider: provider.provider, timeoutMs: scanInput.timeoutMs });
      return behaviour[provider.provider]();
    },
    usage: { totalTokens: 1 },
  });
  return { calls, createScanner };
}

describe("scanWithFallback", () => {
  it("uses the first provider when it succeeds", async () => {
    const { calls, createScanner } = fakeScanners({ gemini: async () => result, openai: async () => result });
    const outcome = await scanWithFallback([gemini, openai], input, { deadline: Date.now() + 300_000, createScanner });
    expect(outcome.provider).toBe(gemini);
    expect(outcome.failures).toEqual([]);
    expect(calls.map((call) => call.provider)).toEqual(["gemini"]);
  });

  it("falls back to the other provider when the first fails", async () => {
    const failed: string[] = [];
    const { calls, createScanner } = fakeScanners({
      gemini: async () => { throw new MenuScannerProviderError(503); },
      openai: async () => result,
    });
    const outcome = await scanWithFallback([gemini, openai], input, {
      deadline: Date.now() + 300_000,
      createScanner,
      onAttemptFailed: (failure) => failed.push(failure.provider.provider),
    });
    expect(outcome.provider).toBe(openai);
    expect(outcome.failures).toHaveLength(1);
    expect(failed).toEqual(["gemini"]);
    expect(calls.map((call) => call.provider)).toEqual(["gemini", "openai"]);
  });

  it("gives the fallback only the time that is left", async () => {
    let clock = 0;
    const { calls, createScanner } = fakeScanners({
      gemini: async () => { clock = 200_000; throw new Error("timed out"); },
      openai: async () => result,
    });
    await scanWithFallback([gemini, openai], input, { deadline: 285_000, createScanner, now: () => clock });
    expect(calls[1]).toEqual({ provider: "openai", timeoutMs: 85_000 });
  });

  it("does not start a fallback without enough time", async () => {
    let clock = 0;
    const { calls, createScanner } = fakeScanners({
      gemini: async () => { clock = 285_000 - minimumFallbackMilliseconds + 1; throw new Error("timed out"); },
      openai: async () => result,
    });
    await expect(scanWithFallback([gemini, openai], input, { deadline: 285_000, createScanner, now: () => clock }))
      .rejects.toBeInstanceOf(AllProvidersFailedError);
    expect(calls.map((call) => call.provider)).toEqual(["gemini"]);
  });

  it("does not retry a menu that is too large for the output budget", async () => {
    const { calls, createScanner } = fakeScanners({
      gemini: async () => { throw new MenuScannerOutputLimitError(); },
      openai: async () => result,
    });
    const failure = await scanWithFallback([gemini, openai], input, { deadline: Date.now() + 300_000, createScanner }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(AllProvidersFailedError);
    expect((failure as AllProvidersFailedError).lastError).toBeInstanceOf(MenuScannerOutputLimitError);
    expect(calls).toHaveLength(1);
  });

  it("reports the last error when every provider fails", async () => {
    const { createScanner } = fakeScanners({
      gemini: async () => { throw new Error("first"); },
      openai: async () => { throw new Error("second"); },
    });
    const failure = await scanWithFallback([gemini, openai], input, { deadline: Date.now() + 300_000, createScanner }).catch((error: unknown) => error) as AllProvidersFailedError;
    expect(failure.failures.map((entry) => entry.provider.provider)).toEqual(["gemini", "openai"]);
    expect((failure.lastError as Error).message).toBe("second");
  });
});

describe("orderAiScanProviders", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    resetAiScanProviderSelection();
    process.env.GEMINI_API_KEY = "gemini-key";
    process.env.OPENAI_API_KEY = "openai-key";
    delete process.env.GEMINI_ENABLED;
    delete process.env.OPENAI_ENABLED;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("alternates which provider goes first, keeping the other as fallback", () => {
    expect(orderAiScanProviders().map((entry) => entry.provider)).toEqual(["gemini", "openai"]);
    expect(orderAiScanProviders().map((entry) => entry.provider)).toEqual(["openai", "gemini"]);
    expect(orderAiScanProviders().map((entry) => entry.provider)).toEqual(["gemini", "openai"]);
  });

  it("has no fallback when only one provider is configured", () => {
    process.env.OPENAI_ENABLED = "0";
    expect(orderAiScanProviders().map((entry) => entry.provider)).toEqual(["gemini"]);
  });
});

describe("provider fallback setting", () => {
  afterEach(() => {
    delete process.env.MENU_SCAN_PROVIDER_FALLBACK_ENABLED;
  });

  it("is off unless switched on", async () => {
    const { getMenuScanConfig } = await import("../src/services/menu-scan-config");
    expect(getMenuScanConfig().providerFallbackEnabled).toBe(false);
    process.env.MENU_SCAN_PROVIDER_FALLBACK_ENABLED = "1";
    expect(getMenuScanConfig().providerFallbackEnabled).toBe(true);
  });
});

describe("isScanTimeout", () => {
  it("recognises a request stopped by AbortSignal.timeout", async () => {
    const error = await new Promise((_, reject) => AbortSignal.timeout(1).addEventListener("abort", function (this: AbortSignal) { reject(this.reason); }))
      .catch((reason: unknown) => reason);
    expect(isScanTimeout(error)).toBe(true);
  });

  it("does not treat other failures as timeouts", () => {
    expect(isScanTimeout(new MenuScannerProviderError(503))).toBe(false);
    expect(isScanTimeout(new DOMException("aborted", "AbortError"))).toBe(false);
    expect(isScanTimeout("TimeoutError")).toBe(false);
  });
});
