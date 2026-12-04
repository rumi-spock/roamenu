import type { UserProfile } from '@roamenu/contracts';
import { validatePasswordForm, type PasswordAuthMode, type PasswordForm } from '@roamenu/shared-utils/auth-form';
import { useEffect, useState } from 'react';
import type { ApiResult, SignIn } from './api';
import { clearAuthToken, loadAuthToken, saveAuthToken } from './auth-storage';
import { api, mockUserName } from './config';
import { errorMessage, formProblemMessage } from './text';

// The signed-in owner. Email and mock sign-in for now; Google and Apple need their client IDs
// registered for this app first (docs/restaurants.md).

export function useSession() {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  const signInAsMockUser = () => run(() => api.mockLogin(mockUserName));

  const signOut = async () => {
    await clearAuthToken();
    api.setAuthToken(null);
    setProfile(null);
  };

  return { ready, profile, error, busy, signInWithPassword, signInAsMockUser, signOut };
}

export type Session = ReturnType<typeof useSession>;
