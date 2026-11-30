import * as AsyncStorageModule from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { MenuApi } from './menu-api';

const trimUrl = (value: string) => value.replace(/\/+$/, '');

export const apiUrl = trimUrl(process.env.EXPO_PUBLIC_API_URL?.trim() || 'http://localhost:3000');
export const publicSiteUrl = trimUrl(process.env.EXPO_PUBLIC_PUBLIC_SITE_URL?.trim() || 'https://roamenu.vercel.app');
export const translationPackRequestVersion = '3';
export const translationFetchCache: RequestCache = process.env.NODE_ENV === 'production' ? 'default' : 'no-store';
export const mockAuthEnabled = process.env.EXPO_PUBLIC_MOCK_AUTH === '1';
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
  translationPack: (language: string) => `roamenu-translations.v3.${language}`,
};

type StorageApi = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};
export const AsyncStorage = AsyncStorageModule.default as unknown as StorageApi;

export const api = new MenuApi(apiUrl);
