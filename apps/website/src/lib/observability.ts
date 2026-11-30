import { isProductionEnvironment } from "@/services/environment";

const requestIds = new WeakMap<Request, string>();

export function getRequestId(request: Request): string {
  const existingId = requestIds.get(request);
  if (existingId) return existingId;

  const requestId = crypto.randomUUID();
  requestIds.set(request, requestId);
  return requestId;
}

export function logEvent(event: string, data: Record<string, unknown> = {}): void {
  console.info(JSON.stringify({ event, timestamp: new Date().toISOString(), ...data }));
}

export function logDebug(event: string, data: Record<string, unknown> = {}): void {
  // Debug logs can include full AI responses, so production never writes them.
  if (process.env.ROAMENU_DEBUG !== "1" || isProductionEnvironment()) return;
  console.debug(JSON.stringify({ event, timestamp: new Date().toISOString(), ...data }));
}

export function logError(event: string, error: unknown, data: Record<string, unknown> = {}): void {
  console.error(JSON.stringify({ event, timestamp: new Date().toISOString(), error: error instanceof Error ? error.message : String(error), ...data }));
}
