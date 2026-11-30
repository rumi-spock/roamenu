import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, TouchableOpacity, Text, View } from 'react-native';
import { apiErrorMessage } from './api-errors';
import { isValidDisplayName } from './auth-form';
import { AccountScreen } from './components/AccountScreen';
import { AccountIcon, CenteredState, RoamenuLogo } from './components/common';
import { MenuResults } from './components/MenuResults';
import { PreferencePrompt } from './components/PreferencePrompt';
import { QrCodeModal } from './components/QrCodeModal';
import { ScanHome } from './components/ScanHome';
import { ScanProgressModal } from './components/ScanProgressModal';
import { SignInScreen } from './components/SignInScreen';
import { api, maxScanPages, publicSiteUrl } from './config';
import { useAuthSession } from './hooks/useAuthSession';
import { useLanguage } from './hooks/useLanguage';
import { useScanSession } from './hooks/useScanSession';
import { useShareLink } from './hooks/useShareLink';
import { useSpeech } from './hooks/useSpeech';
import { useUiText } from './hooks/useUiText';
import type { UserProfile } from './menu-api';
import {
  applyPreferenceMatches,
  formatPreferenceInput,
  parsePreferenceInput,
  type MenuPreference,
} from './menu-domain';
import { styles } from './styles';

export default function MenuScanner() {
  const { language, ready: languageReady, changeLanguage } = useLanguage();
  const { text, authLabels, legalText, allergyDisclaimer, scanMessages } = useUiText(language);
  const [preferences, setPreferences] = useState<MenuPreference[]>([]);
  const [preferenceInput, setPreferenceInput] = useState('');
  const showProfilePreferences = useCallback((profile: UserProfile) => {
    setPreferences(profile.foodPreferences);
    setPreferenceInput(formatPreferenceInput(profile.foodPreferences));
  }, []);
  const auth = useAuthSession(language, authLabels, showProfilePreferences);
  const scan = useScanSession(language);
  const share = useShareLink(scan, language);
  const speak = useSpeech(scan.sourceLanguage);
  const [accountVisible, setAccountVisible] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  // The photo waiting for the first-scan preference prompt, and a key so each prompt starts empty.
  const [pendingAsset, setPendingAsset] = useState<ImagePickerAsset | null>(null);
  const [promptKey, setPromptKey] = useState(0);
  const matchedItems = useMemo(() => applyPreferenceMatches(scan.items, preferences), [scan.items, preferences]);
  const { profile } = auth;

  /** Applies new preferences, and saves them to the account when asked. */
  const updatePreferences = async (next: MenuPreference[], saveToAccount: boolean) => {
    setPreferences(next);
    setPreferenceInput(formatPreferenceInput(next));
    if (!saveToAccount || !profile) return;
    const result = await api.saveProfile(profile.displayName, next);
    if (result.profile) auth.setProfile(result.profile);
    else Alert.alert('Preferences', apiErrorMessage(language, result));
  };

  const handleAsset = async (asset: ImagePickerAsset) => {
    // Ask for preferences before the first scan, unless the user already has some.
    if (preferences.length > 0 || scan.items.length > 0) {
      await scan.scanImage(asset);
      return;
    }
    setPromptKey((key) => key + 1);
    setPendingAsset(asset);
  };

  const confirmPrompt = async (input: string, saveForNextTime: boolean) => {
    const next = parsePreferenceInput(input);
    const asset = pendingAsset;
    setPendingAsset(null);
    await updatePreferences(next, saveForNextTime && next.length > 0);
    if (asset) await scan.scanImage(asset);
  };

  const chooseImage = () =>
    Alert.alert('Scan a menu', 'Choose an image source', [
      {
        text: 'Take photo',
        onPress: async () => {
          const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
          if (!result.canceled && result.assets[0]) await handleAsset(result.assets[0]);
        },
      },
      {
        text: 'Choose from library',
        onPress: async () => {
          const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
          if (!result.canceled && result.assets[0]) await handleAsset(result.assets[0]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const chooseLanguage = async (next: SharedLanguage) => {
    // Results are translated into the old language, so they are cleared.
    if (next !== language && (scan.items.length > 0 || scan.recentScan)) await scan.clearAll();
    await changeLanguage(next);
  };

  const logOut = async () => {
    setAccountBusy(true);
    try {
      await auth.signOut();
      await scan.clearAll();
      setAccountVisible(false);
    } finally {
      setAccountBusy(false);
    }
  };

  const deleteAccount = () =>
    Alert.alert('Delete account', 'This permanently deletes your account and saved preferences.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete account',
        style: 'destructive',
        onPress: async () => {
          setAccountBusy(true);
          const result = await api.deleteProfile();
          setAccountBusy(false);
          if (result.success) await logOut();
          else Alert.alert('Delete account', apiErrorMessage(language, result));
        },
      },
    ]);

  const saveDisplayName = async (name: string): Promise<boolean> => {
    const displayName = name.trim();
    if (!isValidDisplayName(displayName)) {
      Alert.alert('Display name', authLabels.nameLength);
      return false;
    }
    if (!profile) return false;
    setAccountBusy(true);
    const result = await api.saveProfile(displayName, preferences);
    setAccountBusy(false);
    if (!result.profile) {
      Alert.alert('Display name', apiErrorMessage(language, result));
      return false;
    }
    auth.setProfile(result.profile);
    return true;
  };

  if (!auth.ready || !languageReady) return <CenteredState text="Loading Roamenu..." />;
  if ((!api.getAuthToken() || !profile) && scan.items.length === 0) {
    return <SignInScreen text={text} labels={authLabels} auth={auth} />;
  }

  const hasResults = scan.items.length > 0;
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <View style={styles.topBarBrand}>
          {hasResults ? (
            <TouchableOpacity style={styles.backButton} onPress={scan.closeResults}>
              <Text style={styles.backButtonText}>‹</Text>
            </TouchableOpacity>
          ) : null}
          <RoamenuLogo compact />
        </View>
        <TouchableOpacity
          style={styles.accountButton}
          onPress={() => setAccountVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Account"
        >
          <AccountIcon />
        </TouchableOpacity>
      </View>
      {hasResults ? (
        <MenuResults
          key={scan.resultKey}
          text={text}
          language={language}
          allergyDisclaimer={allergyDisclaimer}
          items={matchedItems}
          sections={scan.sections}
          currency={scan.currency}
          sourceLanguage={scan.sourceLanguage}
          pages={scan.pages}
          canAddPage={scan.pageCount < maxScanPages}
          busy={scan.loading}
          share={share}
          speak={speak}
          onAddPage={chooseImage}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScanHome
            text={text}
            recentScan={scan.recentScan}
            busy={scan.loading}
            onScan={chooseImage}
            onRestore={scan.restoreRecentScan}
          />
        </ScrollView>
      )}
      <ScanProgressModal
        visible={scan.loading}
        title={text.analysing}
        messages={scanMessages}
        previewUri={scan.previewUri}
      />
      <PreferencePrompt
        key={promptKey}
        visible={pendingAsset !== null}
        text={text}
        allergyDisclaimer={allergyDisclaimer}
        onConfirm={(input, saveForNextTime) => void confirmPrompt(input, saveForNextTime)}
        onCancel={() => setPendingAsset(null)}
      />
      <QrCodeModal url={share.menuUrl} visible={share.qrVisible} onClose={share.hideQr} />
      <AccountScreen
        visible={accountVisible}
        onClose={() => setAccountVisible(false)}
        text={text}
        legalText={legalText}
        profile={profile}
        language={language}
        busy={accountBusy}
        preferenceInput={preferenceInput}
        preferencePlaceholder={formatPreferenceInput(preferences)}
        onPreferenceInputChange={setPreferenceInput}
        onSavePreferences={(saveToAccount) =>
          void updatePreferences(parsePreferenceInput(preferenceInput), saveToAccount)
        }
        onSaveDisplayName={saveDisplayName}
        onChooseLanguage={(next) => void chooseLanguage(next)}
        onOpenLegalPage={(path) => void Linking.openURL(`${publicSiteUrl}${path}?lang=${encodeURIComponent(language)}`)}
        onLogOut={() => void logOut()}
        onDeleteAccount={deleteAccount}
      />
    </SafeAreaView>
  );
}
