import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Its own key: Roamenu Biz and Roamenu Biz Dev are separate apps with separate storage anyway.
const authTokenKey = 'roamenu-biz-auth-token';
// expo-secure-store has no web version; web is only for local development, so memory will do.
let webToken: string | null = null;

export async function loadAuthToken(): Promise<string | null> {
  if (Platform.OS === 'web') return webToken;
  return SecureStore.getItemAsync(authTokenKey);
}

export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === 'web') webToken = token;
  else await SecureStore.setItemAsync(authTokenKey, token);
}

export async function clearAuthToken(): Promise<void> {
  if (Platform.OS === 'web') webToken = null;
  else await SecureStore.deleteItemAsync(authTokenKey);
}
