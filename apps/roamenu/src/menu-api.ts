import * as AsyncStorageModule from '@react-native-async-storage/async-storage';
import { File as ExpoFile } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { networkErrorCode, type ApiFailure } from './api-errors';
import { readPriceMinor, type FoodPreference, type UserProfile } from '@roamenu/contracts';
import type { MenuScanResult, SharedMenu } from './menu-domain';

const authTokenKey = 'roamenu-mobile-auth-token';
// expo-secure-store has no web implementation; web is only used for local development.
const usesSecureStore = Platform.OS !== 'web';
type StorageApi = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};
const AsyncStorage = AsyncStorageModule.default as unknown as StorageApi;

export type { UserProfile };

// Websites before Phase 5 send the price as priceInPence.
function withPriceMinor<T extends object>(items: T[]): T[] {
  return items.map((item) => ({ ...item, priceMinor: readPriceMinor(item as Record<string, unknown>) }));
}

function normaliseBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function readJson<T>(response: Response): Promise<T | null> {
  const body = await response.text();
  if (!body.trim()) return null;
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

/** The error fields every API error response carries: `{ code, error }`, plus `limit` for quota errors. */
type ErrorBody = { code?: string; error?: string; limit?: number };
type SignInBody = ErrorBody & { token?: string; accessToken?: string; profile?: UserProfile | null };
export type SignInResult = ApiFailure & { token?: string; profile?: UserProfile | null };

function failure(data: ErrorBody | null, fallback: string): ApiFailure {
  return {
    code: data?.code,
    error: data?.error ?? fallback,
    limit: typeof data?.limit === 'number' ? data.limit : undefined,
  };
}

function networkFailure(error: unknown): ApiFailure {
  return { code: networkErrorCode, error: error instanceof Error ? error.message : 'Network request failed.' };
}

export class MenuApi {
  private baseUrl: string;
  private authToken: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = normaliseBaseUrl(baseUrl);
  }

  setAuthToken(token: string | null): void {
    this.authToken = token;
  }

  getAuthToken(): string | null {
    return this.authToken;
  }

  private async signIn(path: string, body: Record<string, unknown>, fallback: string): Promise<SignInResult> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await readJson<SignInBody>(response);
      // Servers before Phase 2 returned `accessToken` from the password routes and `token` elsewhere.
      const token = data?.token ?? data?.accessToken;
      return response.ok && token ? { token, profile: data?.profile } : failure(data, fallback);
    } catch (error) {
      return networkFailure(error);
    }
  }

  mockLogin(displayName: string): Promise<SignInResult> {
    return this.signIn('/api/mobile-auth/mock', { displayName }, 'Unable to start mock login.');
  }

  googleLogin(accessToken: string): Promise<SignInResult> {
    return this.signIn('/api/mobile-auth/google', { accessToken }, 'Unable to sign in with Google.');
  }

  /** `nonce` is the raw value; Apple must have been given its SHA-256. */
  appleLogin(identityToken: string, nonce: string, displayName?: string): Promise<SignInResult> {
    return this.signIn(
      '/api/mobile-auth/apple',
      { identityToken, nonce, displayName },
      'Unable to sign in with Apple.',
    );
  }

  passwordLogin(email: string, password: string): Promise<SignInResult> {
    return this.signIn('/api/mobile-auth/password/login', { email, password }, 'Unable to sign in.');
  }

  passwordRegister(email: string, password: string, displayName: string): Promise<SignInResult> {
    return this.signIn(
      '/api/mobile-auth/password/register',
      { email, password, displayName },
      'Unable to create your account.',
    );
  }

  /** Asks for a password reset email. The answer is the same whether or not the email has an account. */
  async requestPasswordReset(email: string, language: string): Promise<ApiFailure & { sent?: boolean }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/mobile-auth/password/reset-request`, {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, language }),
      });
      const data = await readJson<ErrorBody>(response);
      return response.ok ? { sent: true } : failure(data, 'Unable to send the reset email.');
    } catch (error) {
      return networkFailure(error);
    }
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Client': 'mobile',
      ...(this.authToken ? { Authorization: `Bearer ${this.authToken}` } : {}),
    };
  }

  async scanMenu(imageUri: string, language: string): Promise<MenuScanResult> {
    const empty = { sourceLanguage: '', currency: null, currencyEvidence: null, sections: [], items: [] };
    try {
      const formData = new FormData();
      formData.append('menu', new ExpoFile(imageUri));
      formData.append('language', language);
      const response = await expoFetch(`${this.baseUrl}/api/menu-scan`, {
        method: 'POST',
        body: formData,
        headers: this.headers(),
      });
      const data = await readJson<MenuScanResult & ErrorBody>(response);
      if (response.ok && data) {
        return {
          ...data,
          items: withPriceMinor(Array.isArray(data.items) ? data.items : []),
          currency: data.currencyEvidence?.trim() ? data.currency : null,
        };
      }
      // A gateway timeout from the hosting platform has no JSON body; it means the same as the server's own.
      if (response.status === 504 && !data?.code)
        return { ...empty, code: 'scan_timed_out', error: 'Menu scan timed out.' };
      return { ...empty, ...failure(data, 'Failed to scan menu.') };
    } catch (error) {
      return { ...empty, ...networkFailure(error) };
    }
  }

  async getProfile(): Promise<ApiFailure & { profile?: UserProfile | null }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/profile`, { headers: this.headers() });
      const data = await readJson<ErrorBody & { profile?: UserProfile | null }>(response);
      return response.ok && data ? { profile: data.profile } : failure(data, 'Unable to load your profile.');
    } catch (error) {
      return networkFailure(error);
    }
  }

  async saveProfile(
    displayName: string,
    foodPreferences: FoodPreference[],
  ): Promise<ApiFailure & { profile?: UserProfile }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, foodPreferences }),
      });
      const data = await readJson<ErrorBody & { profile?: UserProfile }>(response);
      return response.ok && data?.profile
        ? { profile: data.profile }
        : failure(data, 'Unable to save your preferences.');
    } catch (error) {
      return networkFailure(error);
    }
  }

  async deleteProfile(): Promise<ApiFailure & { success: boolean }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/profile`, {
        method: 'DELETE',
        headers: this.headers(),
      });
      const data = await readJson<ErrorBody & { success?: boolean }>(response);
      return response.ok && data?.success
        ? { success: true }
        : { success: false, ...failure(data, 'Unable to delete your account.') };
    } catch (error) {
      return { success: false, ...networkFailure(error) };
    }
  }

  async createMenuShare(menu: SharedMenu): Promise<ApiFailure & { shareId?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/menu-shares`, {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify(menu),
      });
      const data = await readJson<ErrorBody & { shareId?: string }>(response);
      return response.ok && data?.shareId ? { shareId: data.shareId } : failure(data, 'Unable to create a share link.');
    } catch (error) {
      return networkFailure(error);
    }
  }

  async getMenuShare(shareId: string): Promise<ApiFailure & { menu?: SharedMenu }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/menu-shares/${encodeURIComponent(shareId)}`, {
        headers: this.headers(),
      });
      const data = await readJson<ErrorBody & { menu?: SharedMenu }>(response);
      return response.ok && data?.menu
        ? { menu: { ...data.menu, items: withPriceMinor(data.menu.items ?? []) } }
        : failure(data, 'Unable to load the shared menu.');
    } catch (error) {
      return networkFailure(error);
    }
  }
}

export async function loadAuthToken(): Promise<string | null> {
  if (!usesSecureStore) return AsyncStorage.getItem(authTokenKey);
  const token = await SecureStore.getItemAsync(authTokenKey);
  if (token) return token;
  // Builds before secure storage kept the token in AsyncStorage; move it once.
  const legacyToken = await AsyncStorage.getItem(authTokenKey);
  if (!legacyToken) return null;
  await SecureStore.setItemAsync(authTokenKey, legacyToken);
  await AsyncStorage.removeItem(authTokenKey);
  return legacyToken;
}

export async function saveAuthToken(token: string): Promise<void> {
  if (usesSecureStore) await SecureStore.setItemAsync(authTokenKey, token);
  else await AsyncStorage.setItem(authTokenKey, token);
}

export async function clearAuthToken(): Promise<void> {
  if (usesSecureStore) await SecureStore.deleteItemAsync(authTokenKey);
  await AsyncStorage.removeItem(authTokenKey);
}
