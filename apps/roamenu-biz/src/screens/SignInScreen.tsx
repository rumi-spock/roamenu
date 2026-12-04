import * as AppleAuthentication from 'expo-apple-authentication';
import type { PasswordAuthMode } from '@roamenu/shared-utils/auth-form';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { AppLanguage } from '../../App';
import { BizLogo, colors, Icon } from '../brand';
import { mockAuthEnabled } from '../config';
import { LanguagePicker } from '../LanguagePicker';
import type { Session } from '../session';
import { text } from '../text';
import { Button, Message, serif, styles } from '../ui';

/** Roamenu's sign-in page: the logo, a serif promise, the three steps, then the form. */
export function SignInScreen({ session, appLanguage }: { session: Session; appLanguage: AppLanguage }) {
  const [mode, setMode] = useState<PasswordAuthMode>('signIn');
  const [choosingLanguage, setChoosingLanguage] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', displayName: '', confirmation: '' });
  const update = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  // "Forgot password?": only the email field, which asks the website to email a reset link.
  const [resetting, setResetting] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const registering = mode === 'register';
  const showResetForm = (show: boolean) => {
    setResetting(show);
    setResetSent(false);
    session.clearError();
  };
  const current = languageOptions.find((option) => option.code === appLanguage.language);
  const steps = [text.scan, text.sync, text.qrCode];

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={local.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={local.topRow}>
            <BizLogo />
            <Pressable
              style={({ pressed }) => [local.languageButton, pressed && styles.pressed]}
              onPress={() => setChoosingLanguage(true)}
              accessibilityRole="button"
              accessibilityLabel={text.appLanguage}
            >
              <Icon name="globe" size={16} color={colors.tealDark} />
              <Text style={local.languageText}>{current?.label ?? appLanguage.language}</Text>
            </Pressable>
          </View>

          <Text style={local.heading}>{text.tagline}</Text>

          <View>
            {steps.map((step, index) => (
              <View key={step} style={local.step}>
                <Text style={local.stepNumber}>{String(index + 1).padStart(2, '0')}</Text>
                <Text style={local.stepTitle}>{step}</Text>
              </View>
            ))}
          </View>

          {resetting ? (
            <View style={local.form}>
              <Text style={local.intro}>{text.resetPasswordIntro}</Text>
              <TextInput
                style={styles.input}
                placeholder={text.email}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={form.email}
                onChangeText={update('email')}
              />
              {resetSent ? <Message>{text.resetLinkSent}</Message> : null}
              <Message kind="error">{session.error}</Message>
              <Button
                label={text.sendResetLink}
                busy={session.busy}
                onPress={() => void session.requestPasswordReset(form.email).then(setResetSent)}
              />
              <Button kind="link" label={text.backToSignIn} onPress={() => showResetForm(false)} />
            </View>
          ) : (
            <View style={local.form}>
              {session.appleAvailable ? (
                // Apple draws and translates its own button; App Review expects it unchanged.
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={
                    registering
                      ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                      : AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
                  }
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={16}
                  style={local.appleButton}
                  onPress={() => void session.signInWithApple()}
                />
              ) : null}
              {registering ? (
                <TextInput
                  style={styles.input}
                  placeholder={text.displayName}
                  placeholderTextColor="#94A3B8"
                  autoComplete="name"
                  value={form.displayName}
                  onChangeText={update('displayName')}
                />
              ) : null}
              <TextInput
                style={styles.input}
                placeholder={text.email}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={form.email}
                onChangeText={update('email')}
              />
              <TextInput
                style={styles.input}
                placeholder={text.password}
                placeholderTextColor="#94A3B8"
                secureTextEntry
                autoComplete={registering ? 'new-password' : 'current-password'}
                value={form.password}
                onChangeText={update('password')}
              />
              {registering ? (
                <TextInput
                  style={styles.input}
                  placeholder={text.confirmPassword}
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  value={form.confirmation}
                  onChangeText={update('confirmation')}
                />
              ) : null}
              <Message kind="error">{session.error}</Message>
              <Button
                label={registering ? text.register : text.signIn}
                busy={session.busy}
                onPress={() => void session.signInWithPassword(mode, form)}
              />
              <Button
                kind="link"
                label={registering ? text.switchToSignIn : text.switchToRegister}
                onPress={() => setMode(registering ? 'signIn' : 'register')}
              />
              {registering ? null : (
                <Button kind="link" label={text.forgotPassword} onPress={() => showResetForm(true)} />
              )}
              {mockAuthEnabled ? (
                <Button kind="secondary" label={text.mockSignIn} onPress={() => void session.signInAsMockUser()} />
              ) : null}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {choosingLanguage ? (
        <LanguagePicker
          current={appLanguage.language}
          onClose={() => setChoosingLanguage(false)}
          onChoose={(language) => void appLanguage.changeLanguage(language)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  content: { flexGrow: 1, gap: 22, justifyContent: 'center', padding: 22, paddingBottom: 44 },
  topRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  languageButton: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  languageText: { color: colors.tealDark, fontSize: 13, fontWeight: '600' },
  heading: { color: colors.ink, fontFamily: serif, fontSize: 32, lineHeight: 38 },
  step: {
    alignItems: 'center',
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 12,
  },
  stepNumber: { color: colors.teal, fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '700' },
  stepTitle: { color: colors.ink, flex: 1, fontSize: 15, fontWeight: '600' },
  form: { gap: 12 },
  intro: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  appleButton: { height: 56, width: '100%' },
});
