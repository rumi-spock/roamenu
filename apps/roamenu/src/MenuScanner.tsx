import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, TouchableOpacity, View } from 'react-native';
import { apiErrorMessage } from './api-errors';
import { isValidDisplayName } from './auth-form';
import { AccountScreen } from './components/AccountScreen';
import { AppMark, CenteredState, Icon, MissingApiUrl, RoamenuLogo } from './components/common';
import { MenuResults } from './components/MenuResults';
import { PreferencePrompt } from './components/PreferencePrompt';
import { QrCodeModal } from './components/QrCodeModal';
import { ScanHome } from './components/ScanHome';
import { ScanProgressModal } from './components/ScanProgressModal';
import { SignInScreen } from './components/SignInScreen';
import { api, apiUrl, maxScanPages, publicSiteUrl } from './config';
import { useAuthSession } from './hooks/useAuthSession';
import { useLanguage } from './hooks/useLanguage';
import { useScanSession } from './hooks/useScanSession';
import { useShareLink } from './hooks/useShareLink';
import { useSpeech } from './hooks/useSpeech';
import { useUiText } from './hooks/useUiText';
import type { UserProfile } from './menu-api';
import type { PreferenceCategory } from '@roamenu/contracts';
import { toggleCategory } from './components/PreferenceChoices';
import {
  applyPreferenceMatches,
  buildPreferences,
  formatPreferenceInput,
  localiseAllergens,
  selectedCategories,
  type MenuPreference,
} from './menu-domain';
import { styles } from './styles';

export default function MenuScanner() {
  return apiUrl ? <MenuScannerScreen /> : <MissingApiUrl />;
}

function MenuScannerScreen() {
  const { language, ready: languageReady, changeLanguage } = useLanguage();
  const { text, scanMessages } = useUiText(language);
  const [preferences, setPreferences] = useState<MenuPreference[]>([]);
  // What the account screen is editing: the chosen categories and the text field for anything else.
  const [preferenceInput, setPreferenceInput] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<PreferenceCategory[]>([]);
  const showProfilePreferences = useCallback((profile: UserProfile) => {
    setPreferences(profile.foodPreferences);
    setPreferenceInput(formatPreferenceInput(profile.foodPreferences));
    setCategoryDraft(selectedCategories(profile.foodPreferences));
  }, []);
  const auth = useAuthSession(language, text, showProfilePreferences);
  const scan = useScanSession(language, text);
  const share = useShareLink(scan, language, text);
  const speak = useSpeech(scan.sourceLanguage, text);
  const [accountVisible, setAccountVisible] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  // The photo waiting for the first-scan preference prompt, and a key so each prompt starts empty.
  const [pendingAsset, setPendingAsset] = useState<ImagePickerAsset | null>(null);
  const [promptKey, setPromptKey] = useState(0);
  const matchedItems = useMemo(
    () => applyPreferenceMatches(localiseAllergens(scan.items, language), preferences, language),
    [scan.items, preferences, language],
  );
  const { profile } = auth;

  /** Applies new preferences, and saves them to the account when asked. */
  const updatePreferences = async (next: MenuPreference[], saveToAccount: boolean) => {
    setPreferences(next);
    setPreferenceInput(formatPreferenceInput(next));
    setCategoryDraft(selectedCategories(next));
    if (!saveToAccount || !profile) return;
    const result = await api.saveProfile(profile.displayName, next);
    if (result.profile) auth.setProfile(result.profile);
    else Alert.alert(text.preferences, apiErrorMessage(language, result));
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

  const confirmPrompt = async (categories: PreferenceCategory[], input: string, saveForNextTime: boolean) => {
    const next = buildPreferences(categories, input);
    const asset = pendingAsset;
    setPendingAsset(null);
    await updatePreferences(next, saveForNextTime && next.length > 0);
    if (asset) await scan.scanImage(asset);
  };

  const pickImage = async (launch: () => Promise<ImagePicker.ImagePickerResult>) => {
    try {
      const result = await launch();
      if (!result.canceled && result.assets[0]) await handleAsset(result.assets[0]);
    } catch (error) {
      Alert.alert(text.scanFailed, error instanceof Error ? error.message : String(error));
    }
  };
  // The camera needs permission first. iOS asks once; after a refusal only Settings can change it.
  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(text.cameraPermissionTitle, text.cameraPermissionMessage, [
        { text: text.cancel, style: 'cancel' },
        ...(permission.canAskAgain ? [] : [{ text: text.openSettings, onPress: () => void Linking.openSettings() }]),
      ]);
      return;
    }
    await pickImage(() => ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 }));
  };
  // The system photo picker needs no permission: the app only receives the photo chosen.
  const chooseFromLibrary = () =>
    pickImage(() => ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 }));
  // The home screen has a button for each source; adding a page asks which one.
  const chooseImage = () =>
    Alert.alert(text.scanAMenu, text.chooseImageSource, [
      { text: text.takePhoto, onPress: () => void takePhoto() },
      { text: text.chooseFromLibrary, onPress: () => void chooseFromLibrary() },
      { text: text.cancel, style: 'cancel' },
    ]);

  // An open or saved menu stays in the language it was translated into, so ask what to do with it.
  const chooseLanguage = (next: SharedLanguage) => {
    if (next === language) return;
    if (scan.items.length === 0 && !scan.recentScan) {
      void changeLanguage(next);
      return;
    }
    Alert.alert(text.changeLanguageTitle, text.changeLanguageMessage, [
      { text: text.cancel, style: 'cancel' },
      { text: text.keepMenu, onPress: () => void changeLanguage(next) },
      {
        text: text.clearMenu,
        style: 'destructive',
        onPress: async () => {
          await scan.clearAll();
          await changeLanguage(next);
        },
      },
    ]);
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
    Alert.alert(text.deleteAccount, text.deleteAccountMessage, [
      { text: text.cancel, style: 'cancel' },
      {
        text: text.deleteAccount,
        style: 'destructive',
        onPress: async () => {
          setAccountBusy(true);
          const result = await api.deleteProfile();
          setAccountBusy(false);
          if (result.success) await logOut();
          else Alert.alert(text.deleteAccount, apiErrorMessage(language, result));
        },
      },
    ]);

  const saveDisplayName = async (name: string): Promise<boolean> => {
    const displayName = name.trim();
    if (!isValidDisplayName(displayName)) {
      Alert.alert(text.displayName, text.nameLength);
      return false;
    }
    if (!profile) return false;
    setAccountBusy(true);
    const result = await api.saveProfile(displayName, preferences);
    setAccountBusy(false);
    if (!result.profile) {
      Alert.alert(text.displayName, apiErrorMessage(language, result));
      return false;
    }
    auth.setProfile(result.profile);
    return true;
  };

  if (!auth.ready || !languageReady) return <CenteredState text={text.loading} />;
  if ((!api.getAuthToken() || !profile) && scan.items.length === 0) {
    return <SignInScreen text={text} auth={auth} />;
  }

  const hasResults = scan.items.length > 0;
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        {hasResults ? (
          <TouchableOpacity
            style={styles.iconButton}
            onPress={scan.closeResults}
            accessibilityRole="button"
            accessibilityLabel={text.close}
          >
            <Icon name="back" />
          </TouchableOpacity>
        ) : (
          <RoamenuLogo compact />
        )}
        {hasResults ? <AppMark size={30} /> : null}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => setAccountVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={text.account}
        >
          <Icon name="user" />
        </TouchableOpacity>
      </View>
      {hasResults ? (
        // A plain container keeps the floating action bar inside the safe area.
        <View style={styles.fill}>
          <MenuResults
            key={`results-${scan.resultKey}`}
            text={text}
            language={language}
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
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScanHome
            text={text}
            recentScan={scan.recentScan}
            busy={scan.loading}
            onTakePhoto={() => void takePhoto()}
            onChooseFromLibrary={() => void chooseFromLibrary()}
            onRestore={scan.restoreRecentScan}
          />
        </ScrollView>
      )}
      <ScanProgressModal
        visible={scan.loading}
        title={text.analysing}
        messages={scanMessages}
        previewUri={scan.previewUri}
        note={scan.largeMenu ? text.largeMenuNote : null}
      />
      <PreferencePrompt
        key={`prompt-${promptKey}`}
        visible={pendingAsset !== null}
        text={text}
        language={language}
        onConfirm={(categories, input, saveForNextTime) => void confirmPrompt(categories, input, saveForNextTime)}
        onCancel={() => setPendingAsset(null)}
      />
      <QrCodeModal url={share.menuUrl} visible={share.qrVisible} text={text} onClose={share.hideQr} />
      <AccountScreen
        visible={accountVisible}
        onClose={() => setAccountVisible(false)}
        text={text}
        profile={profile}
        language={language}
        busy={accountBusy}
        preferenceCategories={categoryDraft}
        onTogglePreferenceCategory={(category) => setCategoryDraft((current) => toggleCategory(current, category))}
        preferenceInput={preferenceInput}
        preferencePlaceholder={formatPreferenceInput(preferences)}
        onPreferenceInputChange={setPreferenceInput}
        onSavePreferences={(saveToAccount) =>
          void updatePreferences(buildPreferences(categoryDraft, preferenceInput), saveToAccount)
        }
        onSaveDisplayName={saveDisplayName}
        onChooseLanguage={chooseLanguage}
        onOpenLegalPage={(path) => void Linking.openURL(`${publicSiteUrl}${path}?lang=${encodeURIComponent(language)}`)}
        onLogOut={() => void logOut()}
        onDeleteAccount={deleteAccount}
      />
    </SafeAreaView>
  );
}
