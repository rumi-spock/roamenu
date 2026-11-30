import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { styles } from '../styles';
import type { AppText } from '@roamenu/shared-utils/app-text';

type Props = {
  visible: boolean;
  text: AppText;
  onConfirm: (input: string, saveForNextTime: boolean) => void;
  onCancel: () => void;
};

/** Asks for food preferences before the first scan. Mount it fresh for each prompt so the fields start empty. */
export function PreferencePrompt({ visible, text, onConfirm, onCancel }: Props) {
  const [input, setInput] = useState('');
  const [saveForNextTime, setSaveForNextTime] = useState(true);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.preferenceModal}>
          <Text style={styles.modalTitle}>{text.beforeScan}</Text>
          <Text style={styles.modalText}>{text.promptHint}</Text>
          <View style={styles.allergyNotice}>
            <Text style={styles.allergyNoticeText}>{text.allergyDisclaimer}</Text>
          </View>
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
          <TouchableOpacity style={styles.confirmButton} onPress={() => onConfirm(input, saveForNextTime)}>
            <Text style={styles.confirmButtonText}>{text.scanMenu}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCancel}>
            <Text style={styles.cancelText}>{text.cancel}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
