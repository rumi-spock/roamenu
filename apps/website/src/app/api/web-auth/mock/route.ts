import { createHash } from "node:crypto";
import { apiError } from "@/lib/api-error";
import { isWebMockSignInEnabled, refuseForeignRequest, signedInJson } from "@/lib/web-sign-in";
import { saveUserProfile } from "@/services/user-profile-store";

export const runtime = "nodejs";

/**
 * Development only: signs in as a test user without a provider or password, `{ displayName }`. The same
 * user IDs as the apps' mock sign-in (`mock-…`), so a mock owner sees the same restaurant on both.
 * Answers 404, as if the route didn't exist, in production or without ROAMENU_MOCK_AUTH=1.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isWebMockSignInEnabled()) return apiError(request, 404, "not_found", "Not found.");
  const refused = refuseForeignRequest(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as { displayName?: unknown } | null;
  const displayName = typeof body?.displayName === "string" ? body.displayName.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (displayName.length < 2) return apiError(request, 400, "invalid_display_name", "Display name must be at least 2 characters.");
  const userId = `mock-${createHash("sha256").update(displayName.toLocaleLowerCase()).digest("hex").slice(0, 24)}`;
  const profile = await saveUserProfile(userId, displayName);
  return signedInJson(request, userId, { profile });
}
