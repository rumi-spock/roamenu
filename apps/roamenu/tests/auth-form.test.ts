import { describe, expect, it } from 'vitest';
import { isValidDisplayName, validatePasswordForm } from '../src/auth-form';

const form = {
  email: 'traveller@example.com',
  password: 'twelve-chars',
  displayName: 'Ana',
  confirmation: 'twelve-chars',
};

describe('email sign-in form', () => {
  it('accepts a complete form', () => {
    expect(validatePasswordForm('signIn', form)).toBeNull();
    expect(validatePasswordForm('register', form)).toBeNull();
  });

  it('reports the first problem', () => {
    expect(validatePasswordForm('signIn', { ...form, email: ' ' })).toBe('emailRequired');
    expect(validatePasswordForm('signIn', { ...form, email: 'no-at-sign' })).toBe('emailRequired');
    expect(validatePasswordForm('signIn', { ...form, password: 'short' })).toBe('passwordTooShort');
    expect(validatePasswordForm('register', { ...form, displayName: ' A ' })).toBe('nameLength');
    expect(validatePasswordForm('register', { ...form, confirmation: 'different-12' })).toBe('passwordsMismatch');
  });

  it('only checks the name and confirmation when registering', () => {
    expect(validatePasswordForm('signIn', { ...form, displayName: '', confirmation: '' })).toBeNull();
  });

  it('limits display names to 2–80 characters after trimming', () => {
    expect(isValidDisplayName('  Jo ')).toBe(true);
    expect(isValidDisplayName('J')).toBe(false);
    expect(isValidDisplayName('x'.repeat(81))).toBe(false);
  });
});
