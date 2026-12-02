const megabyte = 1024 * 1024;

// Vercel rejects request bodies above 4.5 MB before they reach the route.
const defaults = {
  maxUploadBytes: 4 * megabyte,
  dailyUserRequests: 15,
  dailyGlobalRequests: 2_000,
  maxOutputTokens: 8192,
  imageBoundsEnabled: true,
  scanningEnabled: true,
  // Off until the backup provider and its prompt are decided (roadmap, Phase 6 item 3).
  providerFallbackEnabled: false,
} as const;

function integerSetting(name: string, fallback: number, minimum: number, maximum: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

function booleanSetting(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (value === "1" || value === "true" || value === "yes") return true;
  if (value === "0" || value === "false" || value === "no") return false;
  return fallback;
}

export type MenuScanConfig = {
  maxUploadBytes: number;
  dailyUserRequests: number;
  dailyGlobalRequests: number;
  maxOutputTokens: number;
  imageBoundsEnabled: boolean;
  scanningEnabled: boolean;
  /** Retry a failed scan with the other configured provider. */
  providerFallbackEnabled: boolean;
};

export function getMenuScanConfig(): MenuScanConfig {
  return {
    maxUploadBytes: integerSetting("MENU_SCAN_MAX_UPLOAD_BYTES", defaults.maxUploadBytes, megabyte, 25 * megabyte),
    dailyUserRequests: integerSetting("MENU_SCAN_DAILY_USER_REQUESTS", defaults.dailyUserRequests, 1, 10_000),
    dailyGlobalRequests: integerSetting("MENU_SCAN_DAILY_GLOBAL_REQUESTS", defaults.dailyGlobalRequests, 1, 1_000_000),
    maxOutputTokens: integerSetting("MENU_SCAN_MAX_OUTPUT_TOKENS", defaults.maxOutputTokens, 256, 32_768),
    imageBoundsEnabled: booleanSetting("MENU_SCAN_IMAGE_BOUNDS_ENABLED", defaults.imageBoundsEnabled),
    scanningEnabled: booleanSetting("MENU_SCAN_ENABLED", defaults.scanningEnabled),
    providerFallbackEnabled: booleanSetting("MENU_SCAN_PROVIDER_FALLBACK_ENABLED", defaults.providerFallbackEnabled),
  };
}