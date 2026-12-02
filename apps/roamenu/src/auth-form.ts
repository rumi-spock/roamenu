export type PasswordAuthMode = 'signIn' | 'register';
export type PasswordForm = { email: string; password: string; displayName: string; confirmation: string };
export type PasswordFormProblem = 'emailRequired' | 'passwordTooShort' | 'nameLength' | 'passwordsMismatch';

export const minimumPasswordLength = 12;

export function isValidDisplayName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 80;
}

/** Checks the email sign-in form before calling the API; the server applies the same rules. */
export function validatePasswordForm(mode: PasswordAuthMode, form: PasswordForm): PasswordFormProblem | null {
  const email = form.email.trim();
  if (!email || !email.includes('@')) return 'emailRequired';
  if (form.password.length < minimumPasswordLength) return 'passwordTooShort';
  if (mode === 'register' && !isValidDisplayName(form.displayName)) return 'nameLength';
  if (mode === 'register' && form.password !== form.confirmation) return 'passwordsMismatch';
  return null;
}
