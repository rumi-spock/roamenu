import { activeGuestLanguages, canChangeRestaurants, InvalidMenuError, type AccountAccess, type Restaurant } from "@roamenu/contracts";
import { apiError } from "@/lib/api-error";
import { getRequestId, logError } from "@/lib/observability";
import { getAccountAccess } from "@/services/account-subscription";
import { AiScanConfigurationError } from "@/services/ai-scan-provider";
import { AllProvidersFailedError, isScanTimeout } from "@/services/menu-scan-fallback";
import { MenuScannerConfigurationError, MenuScannerOutputLimitError } from "@/services/menu-scanner";
import { InvalidPdfError, PdfTooLongError } from "@/services/pdf-menu";
import { ScanAllowanceError, UploadExpiredError } from "@/services/restaurant-scan";
import { EditAllowanceError, TranslationFailedError } from "@/services/restaurant-translations";
import { authenticateRequest, type RequestClient } from "@/lib/request-auth";
import { recordRestaurantChange } from "@/services/restaurant-changes";
import { allowRequest, rateLimitRules } from "@/services/rate-limit";
import {
  DraftChangedError,
  getRestaurantForMember,
  InvalidRestaurantError,
  LanguageLimitError,
  MenuLimitError,
  RestaurantLimitError,
  SubscriptionRequiredError,
} from "@/services/restaurant-store";

// Shared steps of the /api/restaurants routes. Each returns a Response when the request must stop there.

/** Large enough for a 500-dish draft. */
export const maximumRestaurantBodyBytes = 512 * 1024;

/** The signed-in caller, from the app's bearer token or the website's session cookie (lib/request-auth.ts). */
export async function authenticateOwner(request: Request): Promise<{ userId: string; client: RequestClient } | Response> {
  const user = await authenticateRequest(request);
  if (user === "forbidden") return apiError(request, 403, "forbidden", "This request isn't allowed from here.");
  if (!user) return apiError(request, 401, "authentication_required", "Sign in to manage restaurants.");
  return user;
}

/** Counts a change against the account's daily cap, which stops runaway clients rather than owners. */
export async function allowRestaurantChange(request: Request, userId: string): Promise<Response | null> {
  if (await allowRequest(rateLimitRules.restaurantChanges, `user:${userId}`)) return null;
  return apiError(request, 429, "rate_limited", "Too many changes today. Try again tomorrow.");
}

export function subscriptionRequired(request: Request, access: AccountAccess): Response {
  return apiError(request, 402, "subscription_required", "Subscribe to change your restaurant.", { access });
}

type LoadedRestaurant = { userId: string; client: RequestClient; restaurant: Restaurant; access: AccountAccess };

/**
 * Signs in the caller and loads the restaurant they belong to. Restaurants of other accounts answer
 * not_found, as if they didn't exist. With `change`, also requires a trial or subscription, counts
 * the request against the daily cap and records it in the restaurant's change log.
 */
export async function loadRestaurant(request: Request, restaurantId: string, options: { change: boolean }): Promise<LoadedRestaurant | Response> {
  const owner = await authenticateOwner(request);
  if (owner instanceof Response) return owner;
  const restaurant = await getRestaurantForMember(owner.userId, restaurantId);
  if (!restaurant) return apiError(request, 404, "not_found", "Restaurant not found.");
  const access = await getAccountAccess(owner.userId);
  if (options.change) {
    if (!canChangeRestaurants(access)) return subscriptionRequired(request, access);
    const limited = await allowRestaurantChange(request, owner.userId);
    if (limited) return limited;
    await recordRestaurantChange({
      restaurantId: restaurant.id,
      userId: owner.userId,
      client: owner.client,
      action: `${request.method} ${new URL(request.url).pathname}`,
    });
  }
  return { userId: owner.userId, client: owner.client, restaurant, access };
}

/** Parses a JSON body of at most `maximumRestaurantBodyBytes`. */
export async function readJsonBody(request: Request): Promise<{ body: unknown } | Response> {
  if (Number(request.headers.get("content-length") ?? 0) > maximumRestaurantBodyBytes) {
    return apiError(request, 413, "menu_too_large", "This menu is too large.");
  }
  const text = await request.text();
  if (Buffer.byteLength(text) > maximumRestaurantBodyBytes) return apiError(request, 413, "menu_too_large", "This menu is too large.");
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return apiError(request, 400, "invalid_request", "Invalid request body.");
  }
}

/** Turns the store's errors into API errors; anything unexpected is logged and answered with server_error. */
export function restaurantErrorResponse(request: Request, error: unknown, event: string): Response {
  if (error instanceof InvalidRestaurantError) return apiError(request, 400, "invalid_restaurant", error.message);
  if (error instanceof InvalidMenuError) return apiError(request, 400, "invalid_menu", error.message);
  if (error instanceof LanguageLimitError) {
    return apiError(request, 400, "language_limit_reached", "Your plan allows fewer languages.", { limit: error.limit });
  }
  if (error instanceof RestaurantLimitError) return apiError(request, 409, "restaurant_limit_reached", "Each subscription covers one restaurant.");
  if (error instanceof MenuLimitError) return apiError(request, 409, "menu_limit_reached", "This restaurant has the most menus allowed.");
  if (error instanceof SubscriptionRequiredError) return apiError(request, 402, "subscription_required", "Subscribe to add a restaurant.");
  if (error instanceof ScanAllowanceError) {
    return apiError(request, 429, "scan_allowance_used", "No menu uploads left this month.", { limit: error.limit });
  }
  if (error instanceof InvalidPdfError) return apiError(request, 400, "invalid_pdf", "The PDF could not be read. It may be damaged or password-protected.");
  if (error instanceof PdfTooLongError) {
    return apiError(request, 400, "pdf_too_long", `Upload a PDF of up to ${error.limit} pages.`, { limit: error.limit, pages: error.pages });
  }
  if (error instanceof DraftChangedError) return apiError(request, 409, "draft_changed", "This menu changed on another device. Reload it and make your change again.");
  if (error instanceof UploadExpiredError) return apiError(request, 409, "upload_expired", "This upload has ended. Start a new scan.");
  if (error instanceof EditAllowanceError) {
    return apiError(request, 429, "edit_allowance_used", "Not enough edits or uploads left this month.", { needed: error.needed, remaining: error.remaining });
  }
  if (error instanceof TranslationFailedError) return apiError(request, 502, "translation_failed", "Translation failed. Please try again.");
  const cause = error instanceof AllProvidersFailedError ? error.lastError : error;
  if (cause instanceof AiScanConfigurationError || cause instanceof MenuScannerConfigurationError) {
    return apiError(request, 503, "service_unavailable", "AI is not configured.");
  }
  if (error instanceof AllProvidersFailedError) {
    logError(`${event}_ai`, cause, { requestId: getRequestId(request) });
    if (cause instanceof MenuScannerOutputLimitError) return apiError(request, 422, "menu_too_large", "This page has too many dishes to scan at once. Scan half of it at a time.");
    if (isScanTimeout(cause)) return apiError(request, 504, "scan_timed_out", "This page took too long to scan. Scan half of it at a time.");
    return apiError(request, 502, "scan_failed", "The scan failed. Please try again.");
  }
  logError(event, error, { requestId: getRequestId(request) });
  return apiError(request, 500, "server_error", "Something went wrong. Please try again.");
}

/** The restaurant with only the guest languages its plan allows now: what sync, translations and publishing work on. */
export function withPlanLanguages(restaurant: Restaurant, access: AccountAccess): Restaurant {
  return { ...restaurant, guestLanguages: activeGuestLanguages(restaurant.guestLanguages, access) };
}
