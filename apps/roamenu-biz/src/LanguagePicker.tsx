import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { LanguageFlag } from '../LanguageFlag';
import { filterLanguages } from './language';
import { text } from './text';
import { Field, Screen, styles } from './ui';
import { colors, Icon } from './brand';

/** The interface language, chosen from every app language, each in its own name. */
export function LanguagePicker({
  current,
  onChoose,
  onClose,
}: {
  current: SharedLanguage;
  onChoose: (language: SharedLanguage) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen title={text.appLanguage} onBack={onClose}>
        <Field label={text.searchLanguages} value={query} onChangeText={setQuery} autoCorrect={false} />
        <View>
          {filterLanguages(query).map((option) => (
            <Pressable
              key={option.code}
              style={styles.row}
              onPress={() => onChoose(option.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected: option.code === current }}
            >
              <LanguageFlag code={option.code} emoji={option.flag} />
              <Text style={[styles.rowTitle, styles.rowMain]}>{option.label}</Text>
              {option.code === current ? <Icon name="check" color={colors.teal} /> : null}
            </Pressable>
          ))}
        </View>
      </Screen>
    </Modal>
  );
}
