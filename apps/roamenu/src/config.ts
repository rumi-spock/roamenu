import * as AsyncStorageModule from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { MenuApi } from './menu-api';

const trimUrl = (value: string) => value.replace(/\/+$/, '');

// Set in .env.local for development and in eas.json for builds. There is deliberately no
// default: guessing an address (the old default had the wrong port) fails in confusing ways.
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const apiUrl = configuredApiUrl ? trimUrl(configuredApiUrl) : null;
export const publicSiteUrl = trimUrl(process.env.EXPO_PUBLIC_PUBLIC_SITE_URL?.trim() || 'https://roamenu.vercel.app');
export const translationPackRequestVersion = '3';
export const translationFetchCache: RequestCache = process.env.NODE_ENV === 'production' ? 'default' : 'no-store';
// Development builds only: release builds never offer it, and the server refuses it in production anyway.
export const mockAuthEnabled = typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_MOCK_AUTH === '1';
// Debug builds are Roamenu Dev (com.roamenu.app.dev), signed without the Sign in with Apple capability
// (ios/Roamenu/RoamenuDev.entitlements), because Apple sign-in is tied to the release ID.
export const appleSignInEnabled = Platform.OS === 'ios' && !(typeof __DEV__ !== 'undefined' && __DEV__);
export const mockUserName = process.env.EXPO_PUBLIC_MOCK_USER_NAME?.trim() || 'Local User';
export const maxScanPages = 5;

const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || '';
const googleAndroidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || '';
const googleNativeClientId = Platform.OS === 'ios' ? googleIosClientId : googleAndroidClientId;
export const googleConfig = {
  iosClientId: googleIosClientId,
  androidClientId: googleAndroidClientId,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '',
  nativeClientId: googleNativeClientId,
  nativeRedirectUri: googleNativeClientId
    ? `com.googleusercontent.apps.${googleNativeClientId.replace(/\.apps\.googleusercontent\.com$/, '')}:/oauthredirect`
    : 'roamenu:/oauthredirect',
};

export const storageKeys = {
  activeScan: 'roamenu.active-menu-scan',
  language: 'roamenu-language',
  photosNoticeSeen: 'roamenu.photos-notice-seen',
  translationPack: (language: string) => `roamenu-translations.v3.${language}`,
};

type StorageApi = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};
export const AsyncStorage = AsyncStorageModule.default as unknown as StorageApi;

// The app shows a setup message instead of making requests when apiUrl is missing.
export const api = new MenuApi(apiUrl ?? 'http://api-url-not-set.invalid');
