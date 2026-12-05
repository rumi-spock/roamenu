import {
  dietaryTags,
  type DietaryTag,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuScanLanguage,
  type Restaurant,
  type StoredTranslation,
} from '@roamenu/contracts';
import { dietaryLabel } from '@roamenu/shared-utils/dietary-labels';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { api } from '../config';
import { parsePriceInput, priceInputText } from '@roamenu/shared-utils/prices';
import { errorMessage, text, textLanguage } from '../text';
import { Button, Card, Chip, Field, Message, Screen, styles } from '../ui';
import { colors, Icon } from '../brand';

type Props = {
  restaurant: Restaurant;
  menuId: string;
  item: MenuDraftItem;
  isNew: boolean;
  sections: MenuDraftSection[];
  translations: Partial<Record<MenuScanLanguage, StoredTranslation>>;
  onClose: () => void;
  onSave: (item: MenuDraftItem) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove: (direction: -1 | 1) => void;
  onTranslationsChanged: () => void;
};

const stateLabel = (translation: StoredTranslation): string =>
  translation.state === 'needs_review'
    ? text.stateNeedsReview
    : translation.state === 'outdated'
      ? text.stateOutdated
      : translation.origin === 'owner'
        ? text.stateOwner
        : '';

/** One dish: its details in the restaurant's language, and its translations into each guest language. */
export function DishEditor(props: Props) {
  const { restaurant, item, sections } = props;
  const [name, setName] = useState(item.name);
  const [number, setNumber] = useState(item.number ?? '');
  const [price, setPrice] = useState(priceInputText(item.priceMinor, restaurant.currency));
  const [description, setDescription] = useState(item.description);
  const [tags, setTags] = useState<DietaryTag[]>(item.tags);
  const [isSetMenu, setIsSetMenu] = useState(item.isSetMenu === true);
  const [sectionId, setSectionId] = useState(item.sectionId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState<MenuScanLanguage | null>(null);

  const save = async () => {
    const priceMinor = parsePriceInput(price, restaurant.currency);
    if (!name.trim()) return setError(text.nameRequired);
    if (priceMinor === undefined) return setError(text.priceInvalid);
    setBusy(true);
    await props.onSave({
      ...item,
      name: name.trim(),
      number: number.trim() || null,
      priceMinor,
      description: description.trim(),
      tags,
      sectionId,
      ...(isSetMenu ? { isSetMenu: true } : { isSetMenu: undefined }),
    });
    setBusy(false);
  };

  const confirmDelete = () =>
    Alert.alert(text.deleteDish, item.name, [
      { text: text.cancel, style: 'cancel' },
      { text: text.delete, style: 'destructive', onPress: () => void props.onDelete() },
    ]);

  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}>
      <Screen title={text.dish} onBack={props.onClose}>
        <Field label={text.name} value={name} onChangeText={setName} autoFocus={props.isNew} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field label={text.number} value={number} onChangeText={setNumber} />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label={`${text.price}${restaurant.currency ? ` (${restaurant.currency})` : ''}`}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
            />
          </View>
        </View>
        <Field label={text.description} value={description} onChangeText={setDescription} multiline />

        <Text style={styles.label}>{text.contains}</Text>
        <View style={styles.chips}>
          {dietaryTags.map((tag) => (
            <Chip
              key={tag}
              label={dietaryLabel(tag, textLanguage())}
              selected={tags.includes(tag)}
              onPress={() =>
                setTags((current) =>
                  current.includes(tag) ? current.filter((entry) => entry !== tag) : [...current, tag],
                )
              }
            />
          ))}
        </View>
        <View style={styles.chips}>
          <Chip label={text.setMenu} selected={isSetMenu} onPress={() => setIsSetMenu(!isSetMenu)} />
        </View>

        {sections.length > 0 ? (
          <>
            <Text style={styles.label}>{text.heading}</Text>
            <View style={styles.chips}>
              <Chip label={text.withoutHeading} selected={sectionId === null} onPress={() => setSectionId(null)} />
              {sections.map((section) => (
                <Chip
                  key={section.id}
                  label={section.name}
                  selected={sectionId === section.id}
                  onPress={() => setSectionId(section.id)}
                />
              ))}
            </View>
          </>
        ) : null}

        <Message kind="error">{error}</Message>
        <Button label={text.save} busy={busy} onPress={() => void save()} />

        {!props.isNew ? (
          <>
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
                    <Text style={styles.muted}>
                      {option ? `${option.flag} ${option.label}` : language}
                      {translation && stateLabel(translation) ? ` · ${stateLabel(translation)}` : ''}
                    </Text>
                    <Text style={styles.rowTitle}>{translation?.name ?? text.notTranslated}</Text>
                    {translation?.description ? (
                      <Text style={styles.muted} numberOfLines={2}>
                        {translation.description}
                      </Text>
                    ) : null}
                  </View>
                  <Icon name="chevron" color={colors.muted} />
                </Pressable>
              );
            })}
            <Button kind="danger" label={text.deleteDish} onPress={confirmDelete} />
          </>
        ) : (
          <Text style={styles.muted}>{text.saveDishFirst}</Text>
        )}
      </Screen>

      {translating ? (
        <TranslationEditor
          restaurantId={restaurant.id}
          menuId={props.menuId}
          entryId={item.id}
          language={translating}
          translation={props.translations[translating] ?? null}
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

export type TranslationEditorProps = {
  restaurantId: string;
  menuId: string;
  entryId: string;
  language: MenuScanLanguage;
  translation: StoredTranslation | null;
  /** Headings have only a name: no description or pronunciation. */
  nameOnly?: boolean;
  onClose: () => void;
  onChanged: () => void;
};

/** The owner writes or corrects one translation. Sync never replaces it; "Use AI translation" hands it back. */
export function TranslationEditor({
  restaurantId,
  menuId,
  entryId,
  language,
  translation,
  nameOnly = false,
  onClose,
  onChanged,
}: TranslationEditorProps) {
  const [name, setName] = useState(translation?.name ?? '');
  const [description, setDescription] = useState(translation?.description ?? '');
  const [pronunciation, setPronunciation] = useState(translation?.pronunciation ?? '');
  const [error, setError] = useState('');
  const option = languageOptions.find((candidate) => candidate.code === language);

  const save = async () => {
    if (!name.trim()) return setError(text.nameRequired);
    const result = await api.saveTranslation(restaurantId, menuId, entryId, language, {
      name: name.trim(),
      description: description.trim(),
      pronunciation: pronunciation.trim() || null,
    });
    if (result.ok) onChanged();
    else setError(errorMessage(result));
  };

  const reset = async () => {
    const result = await api.resetTranslation(restaurantId, menuId, entryId, language);
    if (result.ok) onChanged();
    else setError(errorMessage(result));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.35)', flex: 1, justifyContent: 'center', padding: 16 }}>
        <Card>
          <Text style={styles.subtitle}>
            {text.editTranslation} · {option ? `${option.flag} ${option.label}` : language}
          </Text>
          {translation ? <Text style={styles.muted}>{stateLabel(translation)}</Text> : null}
          <Field label={text.name} value={name} onChangeText={setName} />
          {nameOnly ? null : (
            <>
              <Field label={text.description} value={description} onChangeText={setDescription} multiline />
              <Field label={text.pronunciation} value={pronunciation} onChangeText={setPronunciation} />
            </>
          )}
          <Message kind="error">{error}</Message>
          <Button
            label={
              translation?.state === 'needs_review' && name === translation.name ? text.keepTranslation : text.save
            }
            onPress={() => void save()}
          />
          {translation ? <Button kind="secondary" label={text.useAiTranslation} onPress={() => void reset()} /> : null}
          <Button kind="link" label={text.cancel} onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}
