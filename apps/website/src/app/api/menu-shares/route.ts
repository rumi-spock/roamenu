import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError } from "@/lib/observability";
import { createMenuShare, InvalidMenuError } from "@/services/menu-share-store";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

const maximumShareBytes = 512 * 1024;

function tooLarge(request: Request): Response {
  return apiError(request, 413, "menu_too_large", "This menu is too large to share.");
}

export async function POST(request: Request): Promise<Response> {
  const user = await authenticateMobileRequest(request);
  if (!user) return apiError(request, 401, "authentication_required", "Sign in to share menus.");
  if (Number(request.headers.get("content-length") ?? 0) > maximumShareBytes) return tooLarge(request);
  if (!(await allowRequest(rateLimitRules.menuShareCreation, `user:${user.sub}`))) {
    return apiError(request, 429, "rate_limited", "You have created too many share links today. Try again tomorrow.");
  }

  const text = await request.text();
  if (Buffer.byteLength(text) > maximumShareBytes) return tooLarge(request);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return apiError(request, 400, "invalid_menu", "Invalid menu.");
  }

  try {
    const shareId = await createMenuShare(body, user.sub);
    return corsJson(request, { shareId }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof InvalidMenuError) return apiError(request, 400, "invalid_menu", "Invalid menu.");
    logError("menu_share_create_failed", error, { requestId: getRequestId(request) });
    return apiError(request, 500, "server_error", "Unable to create a share link.");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}