import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import * as AppleAuthentication from 'expo-apple-authentication';
import { AccessTokenRequest, makeRedirectUri, type AuthSessionResult } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as Crypto from 'expo-crypto';
import { useEffect, useEffectEvent, useState } from 'react';
import { Platform } from 'react-native';
import { apiErrorMessage } from '../api-errors';
import { validatePasswordForm, type PasswordAuthMode, type PasswordForm } from '../auth-form';
import { api, appleSignInEnabled, googleConfig, mockAuthEnabled, mockUserName } from '../config';
import { clearAuthToken, loadAuthToken, saveAuthToken, type SignInResult, type UserProfile } from '../menu-api';
import type { AppText } from '@roamenu/shared-utils/app-text';

/**
 * The signed-in user and every way of signing in. `onSignedIn` runs whenever a profile
 * is loaded, so the caller can pick up the saved food preferences.
 */
export function useAuthSession(language: SharedLanguage, text: AppText, onSignedIn: (profile: UserProfile) => void) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [googleRequest, , promptGoogle] = Google.useAuthRequest({
    iosClientId: googleConfig.iosClientId,
    androidClientId: googleConfig.androidClientId,
    webClientId: googleConfig.webClientId,
    ...(Platform.OS !== 'web' ? { redirectUri: makeRedirectUri({ native: googleConfig.nativeRedirectUri }) } : {}),
    shouldAutoExchangeCode: false,
    scopes: ['openid', 'profile', 'email'],
    selectAccount: true,
  });

  const profileLoaded = useEffectEvent((next: UserProfile) => {
    setProfile(next);
    onSignedIn(next);
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await loadAuthToken();
      if (!token) return;
      api.setAuthToken(token);
      const result = await api.getProfile();
      if (!active) return;
      if (result.profile) profileLoaded(result.profile);
      else api.setAuthToken(null);
    })()
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
    // Roamenu Dev can't use Sign in with Apple, so it never offers the button.
    if (appleSignInEnabled) {
      void AppleAuthentication.isAvailableAsync()
        .then((available) => {
          if (active) setAppleAvailable(available);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, []);

  const completeSignIn = async (result: SignInResult): Promise<void> => {
    if (!result.token) {
      setError(apiErrorMessage(language, result));
      return;
    }
    await saveAuthToken(result.token);
    api.setAuthToken(result.token);
    const nextProfile = result.profile ?? (await api.getProfile()).profile;
    if (!nextProfile) {
      api.setAuthToken(null);
      await clearAuthToken();
      setError(text.authFailed);
      return;
    }
    setProfile(nextProfile);
    onSignedIn(nextProfile);
  };

  // Users see the translated message; the details are only for debugging.
  const signInFailed = (reason: string, detail?: unknown) => {
    console.warn(`Sign-in failed: ${reason}`, detail ?? '');
    setError(text.authFailed);
  };

  const handleGoogleResult = async (response: AuthSessionResult) => {
    if (response.type === 'error') {
      signInFailed(
        'Google sign-in error',
        response.error?.message ?? response.params.error_description ?? response.params.error,
      );
      return;
    }
    if (response.type !== 'success') return;
    try {
      let authentication = response.authentication;
      if (!authentication && response.params.code && googleRequest) {
        authentication = await new AccessTokenRequest({
          clientId: googleConfig.nativeClientId,
          code: response.params.code,
          redirectUri: googleConfig.nativeRedirectUri,
          extraParams: { code_verifier: googleRequest.codeVerifier ?? '' },
        }).performAsync(Google.discovery);
      }
      const accessToken = authentication?.accessToken ?? response.params.access_token;
      if (!accessToken) {
        signInFailed('Google did not return an access token');
        return;
      }
      await completeSignIn(await api.googleLogin(accessToken));
    } catch (exchangeError) {
      signInFailed('Google token exchange failed', exchangeError);
    }
  };

  const signInWithPassword = async (mode: PasswordAuthMode, form: PasswordForm) => {
    setError('');
    const problem = validatePasswordForm(mode, form);
    if (problem) {
      setError(text[problem]);
      return;
    }
    const email = form.email.trim().toLowerCase();
    setPasswordBusy(true);
    try {
      await completeSignIn(
        mode === 'register'
          ? await api.passwordRegister(email, form.password, form.displayName.trim())
          : await api.passwordLogin(email, form.password),
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  /** Emails a reset link. Returns true once the request was accepted; errors go to `error`. */
  const requestPasswordReset = async (rawEmail: string): Promise<boolean> => {
    setError('');
    const email = rawEmail.trim().toLowerCase();
    if (!email.includes('@')) {
      setError(text.emailRequired);
      return false;
    }
    setPasswordBusy(true);
    try {
      const result = await api.requestPasswordReset(email, language);
      if (!result.sent) setError(apiErrorMessage(language, result));
      return Boolean(result.sent);
    } finally {
      setPasswordBusy(false);
    }
  };

  const signInWithGoogle = async () => {
    setError('');
    if (!googleRequest) {
      setError('Google sign-in is not configured for this build.');
      return;
    }
    setGoogleBusy(true);
    try {
      await handleGoogleResult(await promptGoogle());
    } finally {
      setGoogleBusy(false);
    }
  };

  const signInWithApple = async () => {
    setError('');
    if (!appleAvailable) {
      setError('Apple sign-in is only available on a supported iOS device.');
      return;
    }
    try {
      // Apple puts the hashed nonce in the identity token; the server checks it against the raw value.
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) {
        signInFailed('Apple did not return an identity token');
        return;
      }
      const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
      await completeSignIn(await api.appleLogin(credential.identityToken, rawNonce, name || undefined));
    } catch (appleError) {
      if ((appleError as { code?: string }).code !== 'ERR_REQUEST_CANCELED') setError(text.authFailed);
    }
  };

  const signInAsMockUser = async () => {
    setError('');
    try {
      await completeSignIn(await api.mockLogin(mockUserName));
    } catch (mockError) {
      setError(`Mock login failed: ${mockError instanceof Error ? mockError.message : 'Unknown error.'}`);
    }
  };

  const signOut = async () => {
    await clearAuthToken();
    api.setAuthToken(null);
    setProfile(null);
  };

  return {
    ready,
    profile,
    setProfile,
    error,
    setError,
    passwordBusy,
    googleBusy,
    appleAvailable,
    mockAuthEnabled,
    signInWithPassword,
    requestPasswordReset,
    signInWithGoogle,
    signInWithApple,
    signInAsMockUser,
    signOut,
  };
}

export type AuthSession = ReturnType<typeof useAuthSession>;
