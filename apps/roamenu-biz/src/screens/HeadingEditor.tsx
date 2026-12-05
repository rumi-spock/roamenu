import type { MenuDraftSection, MenuScanLanguage, Restaurant, StoredTranslation } from '@roamenu/contracts';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { colors, Icon } from '../brand';
import { format, text } from '../text';
import { Button, Field, Message, Screen, styles } from '../ui';
import { TranslationEditor } from './DishEditor';

type Props = {
  restaurant: Restaurant;
  menuId: string;
  section: MenuDraftSection;
  translations: Partial<Record<MenuScanLanguage, StoredTranslation>>;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove: (direction: -1 | 1) => void;
  onTranslationsChanged: () => void;
};

/**
 * One heading (a category such as Starters), edited like a dish: its name in the restaurant's
 * language, its place on the menu, and its translation into each guest language.
 */
export function HeadingEditor(props: Props) {
  const { restaurant, section } = props;
  const [name, setName] = useState(section.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState<MenuScanLanguage | null>(null);

  const save = async () => {
    if (!name.trim()) return setError(text.nameRequired);
    setBusy(true);
    await props.onSave(name.trim());
    setBusy(false);
  };

  const confirmDelete = () =>
    Alert.alert(text.delete, format(text.deleteHeadingConfirm, { name: section.name }), [
      { text: text.cancel, style: 'cancel' },
      { text: text.delete, style: 'destructive', onPress: () => void props.onDelete() },
    ]);

  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}>
      <Screen title={text.heading} onBack={props.onClose}>
        <Field label={text.name} value={name} onChangeText={setName} placeholder={text.headingName} />
        <Message kind="error">{error}</Message>
        <Button label={text.save} busy={busy} onPress={() => void save()} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Button kind="secondary" label={text.moveUp} onPress={() => props.onMove(-1)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button kind="secondary" label={text.moveDown} onPress={() => props.onMove(1)} />
          </View>
        </View>

        <Text style={styles.sectionHeading}>{text.translationsTitle}</Text>
        {restaurant.guestLanguages.map((language) => {
          const translation = props.translations[language];
          const option = languageOptions.find((candidate) => candidate.code === language);
          return (
            <Pressable
              key={language}
              style={styles.row}
              onPress={() => setTranslating(language)}
              accessibilityRole="button"
            >
              <View style={styles.rowMain}>
                <Text style={styles.muted}>{option ? `${option.flag} ${option.label}` : language}</Text>
                <Text style={styles.rowTitle}>{translation?.name ?? text.notTranslated}</Text>
              </View>
              <Icon name="chevron" color={colors.muted} />
            </Pressable>
          );
        })}
        <Button kind="danger" label={text.delete} onPress={confirmDelete} />
      </Screen>

      {translating ? (
        <TranslationEditor
          restaurantId={restaurant.id}
          menuId={props.menuId}
          entryId={section.id}
          language={translating}
          translation={props.translations[translating] ?? null}
          nameOnly
          onClose={() => setTranslating(null)}
          onChanged={() => {
            setTranslating(null);
            props.onTranslationsChanged();
          }}
        />
      ) : null}
    </Modal>
  );
}
