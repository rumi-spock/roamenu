import type { NextResponse } from "next/server";
import { corsJson } from "@/lib/cors";

/**
 * Every API error response is `{ code, error }`: the app chooses its translated message from `code`,
 * and `error` is an English fallback for logs and older builds. Codes are listed in docs/api.md.
 */
export const apiErrorCodes = [
  "invalid_request",
  "authentication_required",
  "invalid_credentials",
  "provider_rejected",
  "account_exists",
  "invalid_email",
  "invalid_password",
  "invalid_display_name",
  "rate_limited",
  "scan_limit_reached",
  "daily_capacity_reached",
  "scanning_disabled",
  "mobile_app_required",
  "invalid_image",
  "image_too_large",
  "menu_too_large",
  "invalid_menu",
  "invalid_language",
  "not_found",
  "service_unavailable",
  "scan_failed",
  "server_error",
] as const;

export type ApiErrorCode = (typeof apiErrorCodes)[number];

export type ApiErrorBody = { code: ApiErrorCode; error: string } & Record<string, unknown>;

export function apiError(
  request: Request,
  status: number,
  code: ApiErrorCode,
  error: string,
  extra: Record<string, unknown> = {},
): NextResponse<ApiErrorBody> {
  return corsJson(request, { ...extra, code, error }, { status });
}
