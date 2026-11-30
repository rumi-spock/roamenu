import { languageOptions, type SharedLanguage } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Modal, SafeAreaView, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { UserProfile } from '../menu-api';
import { styles } from '../styles';
import type { AppText, LegalUiText } from '../ui-text';
import { PencilIcon } from './common';

type Props = {
  visible: boolean;
  onClose: () => void;
  text: AppText;
  legalText: LegalUiText;
  profile: UserProfile | null;
  language: SharedLanguage;
  busy: boolean;
  preferenceInput: string;
  preferencePlaceholder: string;
  onPreferenceInputChange: (value: string) => void;
  onSavePreferences: (saveToAccount: boolean) => void;
  onSaveDisplayName: (name: string) => Promise<boolean>;
  onChooseLanguage: (language: SharedLanguage) => void;
  onOpenLegalPage: (path: '/privacy' | '/terms') => void;
  onLogOut: () => void;
  onDeleteAccount: () => void;
};

export function AccountScreen(props: Props) {
  const { text, legalText, profile, language, busy } = props;
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [saveToAccount, setSaveToAccount] = useState(true);

  const saveName = async () => {
    if (await props.onSaveDisplayName(nameInput)) setEditingName(false);
  };

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.accountHeader}>
          <Text style={styles.title}>{text.account}</Text>
          <TouchableOpacity onPress={props.onClose}>
            <Text style={styles.link}>{text.close}</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.accountContent}>
          <View style={styles.displayNameRow}>
            {editingName ? (
              <TextInput
                autoFocus
                value={nameInput}
                onChangeText={setNameInput}
                style={[styles.input, styles.displayNameInput]}
                maxLength={80}
                returnKeyType="done"
                onSubmitEditing={() => void saveName()}
              />
            ) : (
              <Text style={styles.cardTitle}>{profile?.displayName ?? 'Roamenu'}</Text>
            )}
            {editingName ? (
              <TouchableOpacity
                onPress={() => void saveName()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Save display name"
              >
                <Text style={styles.link}>{busy ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => {
                  setNameInput(profile?.displayName ?? '');
                  setEditingName(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Edit display name"
              >
                <PencilIcon />
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.accountSection}>
            <Text style={styles.cardTitle}>{text.preferences}</Text>
            <Text style={styles.cardHint}>{text.preferenceHint}</Text>
            <TextInput
              value={props.preferenceInput}
              onChangeText={props.onPreferenceInputChange}
              placeholder={props.preferencePlaceholder || 'e.g. nuts, dairy'}
              style={styles.input}
              multiline
            />
            <View style={styles.preferenceRow}>
              <Text style={styles.cardHint}>{text.saveForNextTime}</Text>
              <Switch value={saveToAccount} onValueChange={setSaveToAccount} />
            </View>
            <TouchableOpacity onPress={() => props.onSavePreferences(saveToAccount)}>
              <Text style={styles.link}>{text.savePreferences}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.accountSection}>
            <Text style={styles.cardTitle}>{text.language}</Text>
            <Text style={styles.cardHint}>{text.languageHint}</Text>
            {languageOptions.map((option) => (
              <TouchableOpacity
                key={option.code}
                style={[styles.languageRow, option.code === language && styles.languageRowSelected]}
                onPress={() => props.onChooseLanguage(option.code)}
              >
                <Text style={styles.languageFlag}>{option.flag}</Text>
                <Text style={styles.languageLabel}>{option.label}</Text>
                {option.code === language ? <Text style={styles.link}>✓</Text> : null}
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.accountSection}>
            <Text style={styles.cardTitle}>{legalText.sectionTitle}</Text>
            <TouchableOpacity onPress={() => props.onOpenLegalPage('/privacy')}>
              <Text style={styles.link}>{legalText.privacyPolicy}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onOpenLegalPage('/terms')}>
              <Text style={styles.link}>{legalText.termsAndConditions}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.logoutButton} disabled={busy} onPress={props.onLogOut}>
            <Text style={styles.logoutText}>{busy ? 'Working...' : text.logOut}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteButton} disabled={busy} onPress={props.onDeleteAccount}>
            <Text style={styles.deleteText}>{text.deleteAccount}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
