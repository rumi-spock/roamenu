import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { BizApi } from './api';

const trimUrl = (value: string) => value.replace(/\/+$/, '');

// Set in .env.local for development and in eas.json for builds. No default: a guessed address fails in confusing ways.
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const apiUrl = configuredApiUrl ? trimUrl(configuredApiUrl) : null;
/** Where guests open menus: the QR codes point here. */
export const publicSiteUrl = trimUrl(process.env.EXPO_PUBLIC_PUBLIC_SITE_URL?.trim() || 'https://roamenu.com');

/**
 * One-tap sign-in as a test user, for local development. Development builds only: release builds never
 * show it, and the server refuses it in production whatever the app sends (ROAMENU_MOCK_AUTH, NODE_ENV).
 */
export const mockAuthEnabled = typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_MOCK_AUTH === '1';
export const mockUserName = process.env.EXPO_PUBLIC_MOCK_USER_NAME?.trim() || 'Local Owner';

/**
 * Sign in with Apple: iOS release builds only (Roamenu Biz, com.roamenu.biz). Roamenu Biz Dev is built without the
 * capability, so the button would only fail there (app.config.ts sets `extra.appleSignIn`).
 */
export const appleSignInEnabled = Platform.OS === 'ios' && Constants.expoConfig?.extra?.appleSignIn === true;

export const api = new BizApi(apiUrl ?? 'http://api-url-not-set.invalid');

export function guestMenuUrl(restaurantId: string): string {
  return `${publicSiteUrl}/r/${restaurantId}`;
}
