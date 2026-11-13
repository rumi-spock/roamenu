import { corsJson, corsOptions } from "@/lib/cors";
import { getRequestId, logError } from "@/lib/observability";
import { createMenuShare, InvalidMenuError } from "@/services/menu-share-store";
import { authenticateMobileRequest } from "@/services/mobile-auth-token";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";

const maximumShareBytes = 512 * 1024;

function tooLarge(request: Request): Response {
  return corsJson(request, { code: "menu_too_large", error: "This menu is too large to share." }, { status: 413 });
}

export async function POST(request: Request): Promise<Response> {
  const user = await authenticateMobileRequest(request);
  if (!user) return corsJson(request, { code: "authentication_required", error: "Sign in to share menus." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > maximumShareBytes) return tooLarge(request);
  if (!(await allowRequest(rateLimitRules.menuShareCreation, `user:${user.sub}`))) {
    return corsJson(request, { code: "rate_limited", error: "You have created too many share links today. Try again tomorrow." }, { status: 429 });
  }

  const text = await request.text();
  if (Buffer.byteLength(text) > maximumShareBytes) return tooLarge(request);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return corsJson(request, { code: "invalid_menu", error: "Invalid menu." }, { status: 400 });
  }

  try {
    const shareId = await createMenuShare(body, user.sub);
    return corsJson(request, { shareId }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof InvalidMenuError) return corsJson(request, { code: "invalid_menu", error: error.message }, { status: 400 });
    logError("menu_share_create_failed", error, { requestId: getRequestId(request) });
    return corsJson(request, { error: "Unable to create a share link." }, { status: 500 });
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}