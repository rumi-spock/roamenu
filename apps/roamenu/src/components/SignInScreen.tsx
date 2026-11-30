import * as AppleAuthentication from 'expo-apple-authentication';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { PasswordAuthMode } from '../auth-form';
import type { AuthSession } from '../hooks/useAuthSession';
import { styles } from '../styles';
import type { AppText, PasswordAuthLabels } from '../ui-text';
import { HowItWorksPreview, RoamenuLogo } from './common';

type Props = { text: AppText; labels: PasswordAuthLabels; auth: AuthSession };

export function SignInScreen({ text, labels, auth }: Props) {
  const [mode, setMode] = useState<PasswordAuthMode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const registering = mode === 'register';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.authKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.authContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.authCard}>
            <RoamenuLogo />
            <Text style={styles.scanHeading}>{text.chooseConfidence}</Text>
            <HowItWorksPreview text={text} />
            <View style={styles.authPanel}>
              <Text style={styles.authSubtitle}>{text.authSubtitle}</Text>
              {registering ? (
                <TextInput
                  style={styles.authInput}
                  placeholder={labels.displayName}
                  placeholderTextColor="#94A3B8"
                  autoComplete="name"
                  value={displayName}
                  onChangeText={setDisplayName}
                />
              ) : null}
              <TextInput
                style={styles.authInput}
                placeholder={labels.email}
                placeholderTextColor="#94A3B8"
                autoComplete="email"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
              <TextInput
                style={styles.authInput}
                placeholder={labels.password}
                placeholderTextColor="#94A3B8"
                autoComplete={registering ? 'new-password' : 'password'}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
              {registering ? (
                <>
                  <TextInput
                    style={styles.authInput}
                    placeholder={labels.confirmPassword}
                    placeholderTextColor="#94A3B8"
                    autoComplete="new-password"
                    secureTextEntry
                    value={confirmation}
                    onChangeText={setConfirmation}
                  />
                  <Text style={styles.authHint}>{labels.useAtLeast}</Text>
                </>
              ) : null}
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => void auth.signInWithPassword(mode, { email, password, displayName, confirmation })}
                disabled={auth.passwordBusy}
              >
                <Text style={styles.primaryButtonText}>
                  {auth.passwordBusy ? 'Please wait...' : registering ? labels.createAccount : labels.signIn}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setMode(registering ? 'signIn' : 'register');
                  auth.setError('');
                }}
              >
                <Text style={styles.link}>{registering ? labels.switchToSignIn : labels.switchToRegister}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => void auth.signInWithGoogle()}
                disabled={auth.googleBusy}
              >
                <Text style={styles.secondaryButtonText}>
                  {auth.googleBusy ? 'Please wait...' : text.continueGoogle}
                </Text>
              </TouchableOpacity>
              {auth.appleAvailable ? (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={8}
                  style={styles.appleButton}
                  onPress={() => void auth.signInWithApple()}
                />
              ) : null}
              {auth.error ? <Text style={styles.error}>{auth.error}</Text> : null}
              {auth.mockAuthEnabled ? (
                <TouchableOpacity style={styles.secondaryButton} onPress={() => void auth.signInAsMockUser()}>
                  <Text style={styles.secondaryButtonText}>{text.localAuth}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
