import { NextResponse } from "next/server";
import { getRequestId } from "@/lib/observability";

// Native apps send no Origin header; only browser clients (for example Expo web) need configured origins.
function getAllowedOrigins(): Set<string> {
  return new Set(process.env.CORS_ALLOWED_ORIGINS
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) ?? []);
}

function getCorsOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  return origin && getAllowedOrigins().has(origin) ? origin : null;
}

export function corsJson<T>(request: Request, body: T, init?: ResponseInit): NextResponse<T> {
  const response = NextResponse.json(body, init);
  response.headers.set("X-Request-ID", getRequestId(request));
  // API answers are per user (or per request); no browser or shared cache may keep them unless a route says so.
  if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
  const origin = getCorsOrigin(request);
  if (origin) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
    response.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client, X-Device-ID");
  }
  return response;
}

export function corsOptions(request: Request): NextResponse {
  const response = new NextResponse(null, { status: 204 });
  response.headers.set("X-Request-ID", getRequestId(request));
  const origin = getCorsOrigin(request);
  if (origin) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
    response.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client, X-Device-ID");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return response;
}
