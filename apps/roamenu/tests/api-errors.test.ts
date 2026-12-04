import { supportedLanguages } from '@roamenu/shared-utils/translations';
import { describe, expect, it } from 'vitest';
import { apiErrorMessage, networkErrorCode } from '../src/api-errors';

// Mirrors apiErrorCodes in roamenu-website/src/lib/api-error.ts. Codes the user can act on get their own message.
const specificCodes = [
  'authentication_required',
  'invalid_credentials',
  'provider_rejected',
  'account_exists',
  'invalid_email',
  'invalid_password',
  'invalid_display_name',
  'rate_limited',
  'scan_limit_reached',
  'daily_capacity_reached',
  'scanning_disabled',
  'invalid_image',
  'image_too_large',
  'menu_too_large',
  'not_found',
  'owns_restaurants',
  'service_unavailable',
  networkErrorCode,
];

describe('apiErrorMessage', () => {
  it('has a distinct message for every actionable code in every language', () => {
    for (const language of supportedLanguages) {
      const generic = apiErrorMessage(language, { code: 'server_error' });
      for (const code of specificCodes) {
        const message = apiErrorMessage(language, { code, limit: 15 });
        expect(message, `${language} ${code}`).not.toBe(generic);
        expect(message).not.toContain('{limit}');
      }
    }
  });

  it('fills in the daily scan limit', () => {
    expect(apiErrorMessage('en', { code: 'scan_limit_reached', limit: 15 })).toBe(
      'You have reached your daily limit of 15 scans. Try again tomorrow.',
    );
    expect(apiErrorMessage('ja', { code: 'scan_limit_reached', limit: 15 })).toContain('15');
  });

  it('falls back to general wording when the limit is missing', () => {
    expect(apiErrorMessage('en', { code: 'scan_limit_reached' })).toBe(apiErrorMessage('en', { code: 'rate_limited' }));
  });

  it('uses share wording for a menu too large to share', () => {
    expect(apiErrorMessage('en', { code: 'menu_too_large' }, 'share')).toBe('This menu is too large to share.');
    expect(apiErrorMessage('en', { code: 'menu_too_large' })).toContain('one section at a time');
  });

  it('never shows server text for unknown codes or missing codes', () => {
    const generic = 'Something went wrong. Please try again.';
    expect(apiErrorMessage('en', { code: 'something_new', error: 'Internal detail' })).toBe(generic);
    expect(apiErrorMessage('en', { error: 'Internal detail' })).toBe(generic);
  });

  it('falls back to English for an unsupported language', () => {
    expect(apiErrorMessage('xx', { code: 'invalid_credentials' })).toBe('The email address or password is incorrect.');
  });
});
