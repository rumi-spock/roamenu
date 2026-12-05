import { formatText, type TextKey } from "@roamenu/shared-utils/biz-text";

// The owner pages' side of the API: same-origin requests with the session cookie and the header that
// marks them as ours (lib/request-auth.ts). Failures carry the API's `code`, translated by errorText().

export type OwnerText = Record<TextKey, string>;

export type ApiFailure = { ok: false; code: string; status: number; limit?: number; needed?: number; remaining?: number };
export type ApiResult<T> = ({ ok: true } & T) | ApiFailure;

export const ownerSignInPath = "/owner/sign-in";

/**
 * BotID (src/instrumentation-client.ts) holds the password sign-in requests until its check has run. If
 * its script can't load (a blocker, a network problem), it would wait forever; after this long the form
 * says so instead. Google and Apple sign-in don't go through BotID and still work.
 */
const botCheckWaitMs = 20_000;
const botCheckedPaths = /^\/api\/web-auth\/password\//;

function botCheckTimeout(): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("bot_check_timeout")), botCheckWaitMs));
}

export async function ownerApi<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let response: Response;
  try {
    const request = fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "X-Roamenu-Client": "web", ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
    response = await (botCheckedPaths.test(path) ? Promise.race([request, botCheckTimeout()]) : request);
  } catch (error) {
    return { ok: false, code: error instanceof Error && error.message === "bot_check_timeout" ? "bot_detected" : "network_error", status: 0 };
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  // Signed out (session ended, or "sign out everywhere" elsewhere): a full reload to the sign-in page, so
  // nothing from the signed-in page stays in memory. Outside a component, so no router here.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (response.status === 401 && !path.startsWith("/api/web-auth/")) window.location.href = ownerSignInPath;
  if (!response.ok || !data) {
    const number = (key: string) => (typeof data?.[key] === "number" ? (data[key] as number) : undefined);
    const code = typeof data?.code === "string" ? data.code : response.status === 504 ? "scan_timed_out" : "server_error";
    return { ok: false, code, status: response.status, limit: number("limit"), needed: number("needed"), remaining: number("remaining") };
  }
  return { ok: true, ...(data as T) };
}

/** The translated message for a failure, with numbers such as `limit` filled in. */
export function errorText(text: OwnerText, failure: Pick<ApiFailure, "code" | "limit" | "needed" | "remaining">): string {
  const template = (text as Record<string, string | undefined>)[`error_${failure.code}`] ?? text.error_default;
  return formatText(template, { limit: failure.limit ?? "", needed: failure.needed ?? "", remaining: failure.remaining ?? "" });
}

export function formatDate(iso: string | null, language: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" });
}

/**
 * A menu photo or screenshot, shrunk to at most 2,400 pixels and saved as JPEG, as the apps do: sharp
 * enough to read, small enough to upload (the API takes up to 4 MB).
 */
export async function shrinkMenuPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The photo couldn't be read."))), "image/jpeg", 0.82);
  });
}

export { formatText };
