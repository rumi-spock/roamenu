import { hashClientIdentifier } from "@/lib/request-security";
import { getDatabaseClient } from "@/services/database-client";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { getStorageNamespace } from "./environment";

const windowMilliseconds = 5 * 60_000;
const hourlyWindowMilliseconds = 60 * 60_000;
const maximumHourlyRequests = 20;
const memoryRequests = new Map<string, number[]>();
let schemaReady: Promise<void> | null = null;

function scansBeforeCaptcha(): number {
  if (process.env.ROAMENU_ENVIRONMENT === "production") return 3;
  const configuredValue = Number(process.env.TURNSTILE_SCANS_BEFORE_CHALLENGE);
  return Number.isInteger(configuredValue) && configuredValue >= 0 && configuredValue <= 3 ? configuredValue : 3;
}

function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
}

function keyFor(identifier: string, namespace: string): string {
  return hashClientIdentifier(`${getStorageNamespace()}${namespace}:${identifier}`);
}

async function ensureSchema(databaseUrlValue: string): Promise<void> {
  if (!schemaReady) {
    const database = getDatabaseClient(databaseUrlValue);
    schemaReady = database`
      CREATE TABLE IF NOT EXISTS scan_rate_limits (
        client_key TEXT PRIMARY KEY,
        request_times JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.then(() => undefined).catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

export async function allowRequest(
  ipAddress: string,
  deviceId: string,
  maximumRequestsForWindow: number,
  windowMillisecondsForRequest: number,
  namespace: string,
  identifier = ipAddress !== "unknown" ? `ip:${ipAddress}` : `device:${deviceId}`,
): Promise<boolean> {
  const key = keyFor(identifier, namespace);
  const cutoff = Date.now() - windowMillisecondsForRequest;
  const databaseUrlValue = databaseUrl();

  if (!databaseUrlValue) {
    const recentRequests = (memoryRequests.get(key) ?? []).filter((time) => time > cutoff);
    if (recentRequests.length >= maximumRequestsForWindow) {
      memoryRequests.set(key, recentRequests);
      return false;
    }
    memoryRequests.set(key, [...recentRequests, Date.now()]);
    return true;
  }

  const database = getDatabaseClient(databaseUrlValue);
  await ensureSchema(databaseUrlValue);
  const now = Date.now();
  const rows = await database`
    INSERT INTO scan_rate_limits (client_key, request_times, updated_at)
    VALUES (${key}, ${JSON.stringify([now])}::jsonb, NOW())
    ON CONFLICT (client_key) DO UPDATE
    SET request_times = CASE
      WHEN jsonb_array_length(
        COALESCE((
          SELECT jsonb_agg(value)
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(scan_rate_limits.request_times) = 'array'
              THEN scan_rate_limits.request_times
              ELSE '[]'::jsonb
            END
          ) AS entry(value)
          WHERE (value #>> '{}')::bigint > ${cutoff}
        ), '[]'::jsonb)
      ) >= ${maximumRequestsForWindow}
      THEN scan_rate_limits.request_times
      ELSE COALESCE((
        SELECT jsonb_agg(value) || ${JSON.stringify([now])}::jsonb
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(scan_rate_limits.request_times) = 'array'
            THEN scan_rate_limits.request_times
            ELSE '[]'::jsonb
          END
        ) AS entry(value)
        WHERE (value #>> '{}')::bigint > ${cutoff}
      ), ${JSON.stringify([now])}::jsonb)
    END,
    updated_at = NOW()
    RETURNING request_times
  ` as Array<{ request_times: unknown }>;
  const storedRequestTimes = rows[0]?.request_times;
  const requestTimes = typeof storedRequestTimes === "string"
    ? parseRequestTimes(storedRequestTimes)
    : Array.isArray(storedRequestTimes)
      ? storedRequestTimes.filter((time): time is number => typeof time === "number")
      : [];
  return requestTimes.filter((time) => time >= now).length > 0
    && requestTimes.length <= maximumRequestsForWindow;
}

function parseRequestTimes(value: string): number[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((time): time is number => typeof time === "number") : [];
  } catch {
    return [];
  }
}

export type AiScanAccess = "allowed" | "authentication-required" | "captcha-required" | "rate-limited";

export type AiScanClient = "web" | "mobile";

export type AiScanOptions = {
  client?: AiScanClient;
  userId?: string;
};

export async function allowAiScan(
  ipAddress: string,
  deviceId: string,
  captchaPassed = false,
  options: AiScanOptions = {},
): Promise<AiScanAccess> {
  if (options.client === "mobile") {
    const config = getMenuScanConfig();
    if (!options.userId) {
      const anonymousIpAllowed = await allowRequest(ipAddress, deviceId, config.anonymousRequests, config.anonymousWindowMilliseconds, "mobile-anonymous-five-minute-ip", `ip:${ipAddress}`);
      const anonymousDeviceAllowed = await allowRequest(ipAddress, deviceId, config.anonymousRequests, config.anonymousWindowMilliseconds, "mobile-anonymous-five-minute-device", `device:${deviceId}`);
      if (!anonymousIpAllowed || !anonymousDeviceAllowed) return "authentication-required";
    } else {
      const userAllowed = await allowRequest(ipAddress, deviceId, config.authenticatedUserRequests, config.authenticatedWindowMilliseconds, "mobile-authenticated-hour-user", `user:${options.userId}`);
      const deviceAllowed = await allowRequest(ipAddress, deviceId, config.authenticatedDeviceRequests, config.authenticatedWindowMilliseconds, "mobile-authenticated-hour-device", `device:${deviceId}`);
      const ipAllowed = await allowRequest(ipAddress, deviceId, config.authenticatedIpRequests, config.authenticatedWindowMilliseconds, "mobile-authenticated-hour-ip", `ip:${ipAddress}`);
      if (!userAllowed || !deviceAllowed || !ipAllowed) return "rate-limited";
    }
    return "allowed";
  }

  const withinFiveMinutes = await allowRequest(ipAddress, deviceId, scansBeforeCaptcha(), windowMilliseconds, "ai-scan-five-minute");
  if (!withinFiveMinutes && !captchaPassed) return "captcha-required";
  if (!await allowRequest(ipAddress, deviceId, maximumHourlyRequests, hourlyWindowMilliseconds, "ai-scan-hour")) return "rate-limited";
  return "allowed";
}