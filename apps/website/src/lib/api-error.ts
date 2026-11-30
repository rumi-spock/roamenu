import type { NextResponse } from "next/server";
import type { ApiErrorBody, ApiErrorCode } from "@roamenu/contracts";
import { corsJson } from "@/lib/cors";

/**
 * Every API error response is `{ code, error }`: the app chooses its translated message from `code`,
 * and `error` is an English fallback for logs and older builds. Codes are listed in docs/api.md.
 */
export { apiErrorCodes, type ApiErrorBody, type ApiErrorCode } from "@roamenu/contracts";

export function apiError(
  request: Request,
  status: number,
  code: ApiErrorCode,
  error: string,
  extra: Record<string, unknown> = {},
): NextResponse<ApiErrorBody> {
  return corsJson(request, { ...extra, code, error }, { status });
}
