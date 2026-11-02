import { NextResponse } from "next/server";
import { getRequestId } from "@/lib/observability";

const defaultAllowedOrigins = new Set([
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://192.168.1.173:8081",
  "http://localhost:8082",
  "http://127.0.0.1:8082",
  "http://192.168.1.173:8082",
]);

function getAllowedOrigins(): Set<string> {
  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return new Set([...defaultAllowedOrigins, ...(configuredOrigins ?? [])]);
}

function getCorsOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  return origin && getAllowedOrigins().has(origin) ? origin : null;
}

export function corsJson<T>(request: Request, body: T, init?: ResponseInit): NextResponse<T> {
  const response = NextResponse.json(body, init);
  response.headers.set("X-Request-ID", getRequestId(request));
  const origin = getCorsOrigin(request);
  if (origin) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
    response.headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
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
    response.headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client, X-Device-ID");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return response;
}
