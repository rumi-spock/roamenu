const megabyte = 1024 * 1024;

const defaults = {
  maxUploadBytes: 8 * megabyte,
  anonymousRequests: 3,
  anonymousWindowMilliseconds: 5 * 60_000,
  authenticatedUserRequests: 15,
  authenticatedDeviceRequests: 15,
  authenticatedIpRequests: 30,
  authenticatedWindowMilliseconds: 60 * 60_000,
  maxOutputTokens: 8192,
  imageBoundsEnabled: true,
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

export type MenuScanConfig = Omit<{ [key in keyof typeof defaults]: number }, "imageBoundsEnabled"> & { imageBoundsEnabled: boolean };

export function getMenuScanConfig(): MenuScanConfig {
  return {
    maxUploadBytes: integerSetting("MENU_SCAN_MAX_UPLOAD_BYTES", defaults.maxUploadBytes, megabyte, 25 * megabyte),
    anonymousRequests: integerSetting("MENU_SCAN_ANONYMOUS_REQUESTS", defaults.anonymousRequests, 1, 1000),
    anonymousWindowMilliseconds: integerSetting("MENU_SCAN_ANONYMOUS_WINDOW_MS", defaults.anonymousWindowMilliseconds, 60_000, 24 * 60 * 60_000),
    authenticatedUserRequests: integerSetting("MENU_SCAN_AUTHENTICATED_USER_REQUESTS", defaults.authenticatedUserRequests, 1, 10_000),
    authenticatedDeviceRequests: integerSetting("MENU_SCAN_AUTHENTICATED_DEVICE_REQUESTS", defaults.authenticatedDeviceRequests, 1, 10_000),
    authenticatedIpRequests: integerSetting("MENU_SCAN_AUTHENTICATED_IP_REQUESTS", defaults.authenticatedIpRequests, 1, 10_000),
    authenticatedWindowMilliseconds: integerSetting("MENU_SCAN_AUTHENTICATED_WINDOW_MS", defaults.authenticatedWindowMilliseconds, 60_000, 7 * 24 * 60 * 60_000),
    maxOutputTokens: integerSetting("MENU_SCAN_MAX_OUTPUT_TOKENS", defaults.maxOutputTokens, 256, 32_768),
    imageBoundsEnabled: booleanSetting("MENU_SCAN_IMAGE_BOUNDS_ENABLED", defaults.imageBoundsEnabled),
  };
}