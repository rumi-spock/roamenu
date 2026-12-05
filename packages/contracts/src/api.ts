/** Every `code` an API error response can carry. The apps translate these into messages. */
export const apiErrorCodes = [
  'invalid_request',
  'authentication_required',
  'invalid_credentials',
  'provider_rejected',
  'account_exists',
  'invalid_email',
  'invalid_password',
  'invalid_display_name',
  // Password reset: the link is unknown, used or expired; the website can't send email right now.
  'invalid_reset_link',
  'email_unavailable',
  'rate_limited',
  'scan_limit_reached',
  'daily_capacity_reached',
  'scanning_disabled',
  'mobile_app_required',
  'invalid_image',
  'image_too_large',
  'menu_too_large',
  'invalid_menu',
  'invalid_language',
  'not_found',
  'service_unavailable',
  'scan_failed',
  'scan_timed_out',
  'server_error',
  // Roamenu Biz.
  'invalid_restaurant',
  'subscription_required',
  'restaurant_limit_reached',
  'menu_limit_reached',
  'language_limit_reached',
  'owns_restaurants',
  'scan_allowance_used',
  'edit_allowance_used',
  'upload_expired',
  'translation_failed',
  'language_change_limit_reached',
  'invalid_pdf',
  'pdf_too_long',
  'pdf_too_large',
  // Owner pages and Roamenu Biz: a request with the web sign-in cookie that didn't come from our pages;
  // a password account that hasn't confirmed its email; a draft saved over a newer copy; an email
  // confirmation link that is unknown, used or expired; a sign-in the bot check refused.
  'forbidden',
  'email_not_verified',
  'draft_changed',
  'invalid_verification_link',
  'bot_detected',
] as const;

export type ApiErrorCode = (typeof apiErrorCodes)[number];

/** Error responses: `{ code, error }`, plus fields such as `limit` for quota errors. */
export type ApiErrorBody = { code: ApiErrorCode; error: string } & Record<string, unknown>;

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && (apiErrorCodes as readonly string[]).includes(value);
}

export type FoodPreference = { id: string; label: string };

export type UserProfile = {
  userId: string;
  displayName: string;
  foodPreferences: FoodPreference[];
};
