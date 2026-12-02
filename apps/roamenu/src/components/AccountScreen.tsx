import type { PreferenceCategory } from '@roamenu/contracts';
import { languageOptions, type SharedLanguage } from '@roamenu/shared-utils/translations';
import { filterLanguageOptions } from '../locale';
import { useState } from 'react';
import { Modal, SafeAreaView, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { UserProfile } from '../menu-api';
import { styles } from '../styles';
import type { AppText } from '@roamenu/shared-utils/app-text';
import { LanguageFlag, PencilIcon } from './common';
import { PreferenceChoices } from './PreferenceChoices';

type Props = {
  visible: boolean;
  onClose: () => void;
  text: AppText;
  profile: UserProfile | null;
  language: SharedLanguage;
  busy: boolean;
  preferenceCategories: PreferenceCategory[];
  onTogglePreferenceCategory: (category: PreferenceCategory) => void;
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
  const { text, profile, language, busy } = props;
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [saveToAccount, setSaveToAccount] = useState(true);
  const [languageQuery, setLanguageQuery] = useState('');
  const languages = filterLanguageOptions(languageOptions, languageQuery);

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
                accessibilityLabel={text.save}
              >
                <Text style={styles.link}>{busy ? text.saving : text.save}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => {
                  setNameInput(profile?.displayName ?? '');
                  setEditingName(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={text.editDisplayName}
              >
                <PencilIcon />
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.accountSection}>
            <Text style={styles.cardTitle}>{text.preferences}</Text>
            <Text style={styles.cardHint}>{text.preferenceHint}</Text>
            <PreferenceChoices
              language={language}
              selected={props.preferenceCategories}
              onToggle={props.onTogglePreferenceCategory}
            />
            <TextInput
              value={props.preferenceInput}
              onChangeText={props.onPreferenceInputChange}
              placeholder={props.preferencePlaceholder || text.preferencePlaceholder}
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
            <TextInput
              value={languageQuery}
              onChangeText={setLanguageQuery}
              placeholder={text.searchLanguages}
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              accessibilityLabel={text.searchLanguages}
            />
            {languages.length === 0 ? <Text style={styles.cardHint}>{text.noLanguagesFound}</Text> : null}
            {languages.map((option) => (
              <TouchableOpacity
                key={option.code}
                style={[styles.languageRow, option.code === language && styles.languageRowSelected]}
                onPress={() => props.onChooseLanguage(option.code)}
              >
                <LanguageFlag code={option.code} emoji={option.flag} style={styles.languageFlag} />
                <Text style={styles.languageLabel}>{option.label}</Text>
                {option.code === language ? <Text style={styles.link}>✓</Text> : null}
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.accountSection}>
            <Text style={styles.cardTitle}>{text.legalTitle}</Text>
            <TouchableOpacity onPress={() => props.onOpenLegalPage('/privacy')}>
              <Text style={styles.link}>{text.privacyPolicy}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onOpenLegalPage('/terms')}>
              <Text style={styles.link}>{text.termsAndConditions}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.logoutButton} disabled={busy} onPress={props.onLogOut}>
            <Text style={styles.logoutText}>{busy ? text.working : text.logOut}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteButton} disabled={busy} onPress={props.onDeleteAccount}>
            <Text style={styles.deleteText}>{text.deleteAccount}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
