import { createHash } from "node:crypto";

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const forwardedIp = forwardedFor?.split(",")[0]?.trim();
  return forwardedIp || request.headers.get("x-real-ip")?.trim() || "unknown";
}

// Relies on the hosting proxy (Vercel) overwriting X-Forwarded-For; the device header is only a fallback.
export function getClientIdentifier(request: Request): string {
  const ipAddress = getClientIp(request);
  if (ipAddress !== "unknown") return `ip:${ipAddress}`;
  return `device:${request.headers.get("x-device-id")?.trim().slice(0, 128) || "unknown"}`;
}

export function hashClientIdentifier(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hasAllowedImageSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return bytes.length >= 8 && bytes.slice(0, 8).every((byte, index) => byte === [137, 80, 78, 71, 13, 10, 26, 10][index]);
  }
  if (mimeType === "image/webp") {
    return bytes.length >= 12
      && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export function isBoundedString(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximumLength;
}