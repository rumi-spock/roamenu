import type { PasswordAuthMode } from '@roamenu/shared-utils/auth-form';
import { useState } from 'react';
import { SafeAreaView, ScrollView, Text, View } from 'react-native';
import type { AppLanguage } from '../../App';
import { mockAuthEnabled } from '../config';
import { LanguagePicker } from '../LanguagePicker';
import { languageOptions } from '@roamenu/shared-utils/translations';
import type { Session } from '../session';
import { text } from '../text';
import { Button, Field, Message, styles } from '../ui';

export function SignInScreen({ session, appLanguage }: { session: Session; appLanguage: AppLanguage }) {
  const [mode, setMode] = useState<PasswordAuthMode>('signIn');
  const [choosingLanguage, setChoosingLanguage] = useState(false);
  const current = languageOptions.find((option) => option.code === appLanguage.language);
  const [form, setForm] = useState({ email: '', password: '', displayName: '', confirmation: '' });
  const update = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'flex-end' }}>
          <Button
            kind="link"
            label={`🌐 ${current?.label ?? appLanguage.language}`}
            onPress={() => setChoosingLanguage(true)}
          />
        </View>
        <Text style={styles.sectionHeading}>ROAMENU BIZ</Text>
        <Text style={styles.title}>{text.tagline}</Text>
        <View style={{ gap: 12 }}>
          {mode === 'register' ? (
            <Field
              label={text.displayName}
              value={form.displayName}
              onChangeText={update('displayName')}
              autoComplete="name"
            />
          ) : null}
          <Field
            label={text.email}
            value={form.email}
            onChangeText={update('email')}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
          <Field
            label={text.password}
            value={form.password}
            onChangeText={update('password')}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          />
          {mode === 'register' ? (
            <Field
              label={text.confirmPassword}
              value={form.confirmation}
              onChangeText={update('confirmation')}
              secureTextEntry
            />
          ) : null}
        </View>
        <Message kind="error">{session.error}</Message>
        <View style={styles.buttons}>
          <Button
            label={mode === 'register' ? text.register : text.signIn}
            busy={session.busy}
            onPress={() => void session.signInWithPassword(mode, form)}
          />
          <Button
            kind="link"
            label={mode === 'register' ? text.switchToSignIn : text.switchToRegister}
            onPress={() => setMode(mode === 'register' ? 'signIn' : 'register')}
          />
          {mockAuthEnabled ? (
            <Button kind="secondary" label={text.mockSignIn} onPress={() => void session.signInAsMockUser()} />
          ) : null}
        </View>
      </ScrollView>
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
