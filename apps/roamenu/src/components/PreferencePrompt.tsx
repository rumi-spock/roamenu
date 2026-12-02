import type { PreferenceCategory } from '@roamenu/contracts';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { styles } from '../styles';
import type { AppText } from '@roamenu/shared-utils/app-text';
import { PreferenceChoices, toggleCategory } from './PreferenceChoices';

type Props = {
  visible: boolean;
  text: AppText;
  language: string;
  onConfirm: (categories: PreferenceCategory[], input: string, saveForNextTime: boolean) => void;
  onCancel: () => void;
};

/** Asks for food preferences before the first scan. Mount it fresh for each prompt so the fields start empty. */
export function PreferencePrompt({ visible, text, language, onConfirm, onCancel }: Props) {
  const [categories, setCategories] = useState<PreferenceCategory[]>([]);
  const [input, setInput] = useState('');
  const [saveForNextTime, setSaveForNextTime] = useState(true);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView style={styles.preferenceModal} contentContainerStyle={styles.preferenceModalContent}>
          <Text style={styles.modalTitle}>{text.beforeScan}</Text>
          <Text style={styles.modalText}>{text.promptHint}</Text>
          <View style={styles.allergyNotice}>
            <Text style={styles.allergyNoticeText}>{text.allergyDisclaimer}</Text>
          </View>
          <Text style={styles.cardHint}>{text.preferenceHint}</Text>
          <PreferenceChoices
            language={language}
            selected={categories}
            onToggle={(category) => setCategories((current) => toggleCategory(current, category))}
          />
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={text.preferencePlaceholder}
            style={styles.preferenceInput}
            multiline
          />
          <View style={styles.preferenceRow}>
            <Text style={styles.cardHint}>{text.saveNextTime}</Text>
            <Switch value={saveForNextTime} onValueChange={setSaveForNextTime} />
          </View>
          <TouchableOpacity style={styles.confirmButton} onPress={() => onConfirm(categories, input, saveForNextTime)}>
            <Text style={styles.confirmButtonText}>{text.scanMenu}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCancel}>
            <Text style={styles.cancelText}>{text.cancel}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
