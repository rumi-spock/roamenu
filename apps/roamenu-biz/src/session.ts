import type { UserProfile } from '@roamenu/contracts';
import { validatePasswordForm, type PasswordAuthMode, type PasswordForm } from '@roamenu/shared-utils/auth-form';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { useEffect, useState } from 'react';
import type { ApiResult, SignIn } from './api';
import { clearAuthToken, loadAuthToken, saveAuthToken } from './auth-storage';
import { api, appleSignInEnabled, mockUserName } from './config';
import { errorMessage, formProblemMessage, textLanguage } from './text';

// The signed-in owner: email, Apple (iOS release builds) and mock sign-in. Google needs its client IDs
// registered for this app first (docs/restaurants.md).

export function useSession() {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await loadAuthToken();
      if (!token) return;
      api.setAuthToken(token);
      const result = await api.getProfile();
      if (!active) return;
      if (result.ok && result.profile) setProfile(result.profile);
      else if (!result.ok && result.code === 'authentication_required') {
        api.setAuthToken(null);
        await clearAuthToken();
      }
    })()
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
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

  const complete = async (result: ApiResult<SignIn>) => {
    if (!result.ok) {
      setError(errorMessage(result));
      return;
    }
    await saveAuthToken(result.token);
    api.setAuthToken(result.token);
    const loaded = result.profile ? { ok: true as const, profile: result.profile } : await api.getProfile();
    setProfile(loaded.ok ? loaded.profile : null);
  };

  const run = async (action: () => Promise<ApiResult<SignIn>>) => {
    setError('');
    setBusy(true);
    try {
      await complete(await action());
    } finally {
      setBusy(false);
    }
  };

  const signInWithPassword = (mode: PasswordAuthMode, form: PasswordForm) => {
    const problem = validatePasswordForm(mode, form);
    if (problem) {
      setError(formProblemMessage(problem));
      return Promise.resolve();
    }
    const email = form.email.trim().toLowerCase();
    return run(() =>
      mode === 'register'
        ? api.passwordRegister(email, form.password, form.displayName.trim())
        : api.passwordLogin(email, form.password),
    );
  };

  /** Emails a reset link in the app's language. Returns true once the request was accepted. */
  const requestPasswordReset = async (rawEmail: string): Promise<boolean> => {
    setError('');
    const email = rawEmail.trim().toLowerCase();
    if (!email.includes('@')) {
      setError(formProblemMessage('emailRequired'));
      return false;
    }
    setBusy(true);
    try {
      const result = await api.requestPasswordReset(email, textLanguage());
      if (!result.ok) setError(errorMessage(result));
      return result.ok;
    } finally {
      setBusy(false);
    }
  };

  const signInWithApple = async () => {
    setError('');
    let credential: AppleAuthentication.AppleAuthenticationCredential;
    // Apple puts the hashed nonce in the identity token; the server checks it against the raw value.
    const rawNonce = Crypto.randomUUID();
    try {
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
    } catch (appleError) {
      if ((appleError as { code?: string }).code !== 'ERR_REQUEST_CANCELED') {
        console.warn('Apple sign-in failed', appleError);
        setError(errorMessage({ code: 'provider_rejected' }));
      }
      return;
    }
    if (!credential.identityToken) {
      setError(errorMessage({ code: 'provider_rejected' }));
      return;
    }
    // Apple gives the name only on the first sign-in; the server keeps the saved one after that.
    const identityToken = credential.identityToken;
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
    await run(() => api.appleLogin(identityToken, rawNonce, name || undefined));
  };

  const signInAsMockUser = () => run(() => api.mockLogin(mockUserName));

  const signOut = async () => {
    await clearAuthToken();
    api.setAuthToken(null);
    setProfile(null);
  };

  return {
    ready,
    profile,
    error,
    clearError: () => setError(''),
    busy,
    appleAvailable,
    signInWithPassword,
    requestPasswordReset,
    signInWithApple,
    signInAsMockUser,
    signOut,
  };
}

export type Session = ReturnType<typeof useSession>;
