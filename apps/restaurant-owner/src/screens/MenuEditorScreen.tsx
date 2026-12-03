import {
  formatMenuPrice,
  type MenuDraft,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuTranslationStatus,
  type RestaurantMenu,
} from '@roamenu/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { ApiFailure, RestaurantDetails } from '../api';
import { api } from '../config';
import {
  addItem,
  addSection,
  emptyItem,
  groupDraft,
  moveItem,
  moveSection,
  removeItem,
  removeSection,
  renameSection,
  updateItem,
} from '../draft-editing';
import { pickMenuPhoto } from '../photos';
import { errorMessage, format, text } from '../text';
import { Button, Card, Field, Loading, Message, Screen, styles } from '../ui';
import { DishEditor } from './DishEditor';

type Props = { details: RestaurantDetails; menuId: string; onChanged: () => void; onBack: () => void };

export function MenuEditorScreen({ details, menuId, onChanged, onBack }: Props) {
  const { restaurant } = details;
  const [menu, setMenu] = useState<RestaurantMenu | null>(null);
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [status, setStatus] = useState<MenuTranslationStatus | null>(null);
  const [editing, setEditing] = useState<{ item: MenuDraftItem; isNew: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [headingName, setHeadingName] = useState('');
  const [renamingSection, setRenamingSection] = useState<MenuDraftSection | null>(null);
  const [menuName, setMenuName] = useState<string | null>(null);

  const fail = (failure: ApiFailure) => setError(errorMessage(failure));

  const loadStatus = useCallback(async () => {
    const result = await api.getTranslations(restaurant.id, menuId);
    if (result.ok) setStatus(result);
  }, [restaurant.id, menuId]);

  useEffect(() => {
    void (async () => {
      const result = await api.getDraft(restaurant.id, menuId);
      if (!result.ok) {
        fail(result);
        return;
      }
      setMenu(result.menu);
      setDraft(result.draft);
      await loadStatus();
    })();
  }, [restaurant.id, menuId, loadStatus]);

  /** Shows the change at once and saves it; translations are only updated when the owner syncs. */
  const commit = async (next: MenuDraft) => {
    const previous = draft;
    setDraft(next);
    setError('');
    const result = await api.saveDraft(restaurant.id, menuId, next);
    if (!result.ok) {
      setDraft(previous);
      fail(result);
      return false;
    }
    void loadStatus();
    return true;
  };

  const scanPages = async (
    source: 'camera' | 'library',
    mode: 'replace' | 'append',
    uploadId: string | null,
  ): Promise<void> => {
    const uri = await pickMenuPhoto(source);
    if (!uri) return;
    setBusy(text.scanning);
    setError('');
    const result = await api.scanPage(restaurant.id, menuId, uri, { uploadId, mode });
    setBusy(null);
    if (!result.ok) {
      fail(result);
      return;
    }
    setDraft(result.draft);
    onChanged();
    void loadStatus();
    if (result.pagesLeft > 0) {
      Alert.alert(
        text.anotherPageTitle,
        format(text.anotherPageMessage, { count: result.addedItems, pages: result.pagesLeft }),
        [
          { text: text.done, style: 'cancel' },
          { text: text.takePhoto, onPress: () => void scanPages('camera', 'append', result.uploadId) },
          { text: text.chooseFromLibrary, onPress: () => void scanPages('library', 'append', result.uploadId) },
        ],
      );
    }
  };

  const startScan = () => {
    const chooseSource = (mode: 'replace' | 'append') =>
      Alert.alert(text.scan, undefined, [
        { text: text.cancel, style: 'cancel' },
        { text: text.takePhoto, onPress: () => void scanPages('camera', mode, null) },
        { text: text.chooseFromLibrary, onPress: () => void scanPages('library', mode, null) },
      ]);
    if (!draft || draft.items.length === 0) {
      chooseSource('replace');
      return;
    }
    Alert.alert(text.replaceOrAddTitle, text.replaceOrAddMessage, [
      { text: text.cancel, style: 'cancel' },
      { text: text.replace, style: 'destructive', onPress: () => chooseSource('replace') },
      { text: text.addToMenu, onPress: () => chooseSource('append') },
    ]);
  };

  const sync = async (): Promise<boolean> => {
    setBusy(text.syncing);
    setError('');
    setNotice('');
    const result = await api.syncTranslations(restaurant.id, menuId);
    setBusy(null);
    onChanged();
    await loadStatus();
    if (!result.ok) {
      fail(result);
      return false;
    }
    const notes: string[] = [text.syncDone];
    if (result.charged === 'upload') notes.push(text.syncUsedUpload);
    if (result.failedLanguages.length > 0)
      notes.push(format(text.syncPartial, { languages: result.failedLanguages.join(', ') }));
    setNotice(notes.join(' '));
    return result.failedLanguages.length === 0;
  };

  const publishNow = async () => {
    setBusy(text.publishing);
    setError('');
    const result = await api.publishMenu(restaurant.id, menuId);
    setBusy(null);
    if (result.ok) setNotice(text.published);
    else fail(result);
  };

  const publish = () => {
    if (!status || status.toTranslate === 0) {
      void publishNow();
      return;
    }
    Alert.alert(text.publishMissingTitle, text.publishMissingMessage, [
      { text: text.cancel, style: 'cancel' },
      { text: text.publishAnyway, onPress: () => void publishNow() },
      { text: text.syncAndPublish, onPress: () => void sync().then(() => publishNow()) },
    ]);
  };

  const saveMenuName = async () => {
    if (!menuName?.trim()) return;
    const result = await api.renameMenu(restaurant.id, menuId, menuName.trim());
    if (!result.ok) {
      fail(result);
      return;
    }
    setMenu(result.menu);
    setMenuName(null);
    onChanged();
    void loadStatus();
  };

  const menuOptions = () =>
    Alert.alert(text.menuOptions, undefined, [
      { text: text.cancel, style: 'cancel' },
      { text: text.renameMenu, onPress: () => setMenuName(menu?.name ?? '') },
      {
        text: text.deleteMenu,
        style: 'destructive',
        onPress: () =>
          Alert.alert(text.deleteMenu, format(text.deleteMenuConfirm, { name: menu?.name ?? '' }), [
            { text: text.cancel, style: 'cancel' },
            {
              text: text.delete,
              style: 'destructive',
              onPress: () =>
                void api.deleteMenu(restaurant.id, menuId).then((result) => {
                  if (!result.ok) return fail(result);
                  onChanged();
                  onBack();
                }),
            },
          ]),
      },
    ]);

  const sectionOptions = (section: MenuDraftSection) =>
    Alert.alert(section.name, undefined, [
      { text: text.cancel, style: 'cancel' },
      { text: text.rename, onPress: () => setRenamingSection(section) },
      { text: text.moveUp, onPress: () => draft && void commit(moveSection(draft, section.id, -1)) },
      { text: text.moveDown, onPress: () => draft && void commit(moveSection(draft, section.id, 1)) },
      {
        text: text.delete,
        style: 'destructive',
        onPress: () =>
          Alert.alert(text.delete, format(text.deleteHeadingConfirm, { name: section.name }), [
            { text: text.cancel, style: 'cancel' },
            {
              text: text.delete,
              style: 'destructive',
              onPress: () => draft && void commit(removeSection(draft, section.id)),
            },
          ]),
      },
    ]);

  if (!draft || !menu) {
    return (
      <Screen title={text.loading} onBack={onBack}>
        {error ? <Message kind="error">{error}</Message> : <Loading />}
      </Screen>
    );
  }

  return (
    <Screen title={menu.name} onBack={onBack} action={<Button kind="link" label="⋯" onPress={menuOptions} />}>
      {menuName !== null ? (
        <Card>
          <Field label={text.renameMenu} value={menuName} onChangeText={setMenuName} autoFocus />
          <Button label={text.save} onPress={() => void saveMenuName()} />
          <Button kind="link" label={text.cancel} onPress={() => setMenuName(null)} />
        </Card>
      ) : null}

      <Card>
        <Text style={styles.subtitle}>{text.translationsTitle}</Text>
        {status ? (
          <>
            <Text style={styles.body}>
              {status.toTranslate > 0 ? format(text.toTranslate, { count: status.toTranslate }) : text.allTranslated}
            </Text>
            {status.editsNeeded > 0 ? (
              <Text style={styles.muted}>{format(text.editsNeeded, { count: status.editsNeeded })}</Text>
            ) : null}
            {status.needsReview > 0 ? (
              <Message kind="warning">{format(text.needsReview, { count: status.needsReview })}</Message>
            ) : null}
          </>
        ) : null}
        <View style={styles.buttons}>
          <Button
            kind="secondary"
            label={text.sync}
            onPress={() => void sync()}
            disabled={!status || status.toTranslate === 0 || busy !== null}
          />
          <Button label={text.publish} onPress={publish} disabled={draft.items.length === 0 || busy !== null} />
        </View>
      </Card>

      {busy ? <Loading label={busy} /> : null}
      <Message kind="error">{error}</Message>
      <Message>{notice}</Message>

      <Button kind="secondary" label={text.scan} onPress={startScan} disabled={busy !== null} />
      {draft.items.length === 0 ? <Text style={styles.muted}>{text.emptyMenu}</Text> : null}

      {groupDraft(draft).map((group) => (
        <View key={group.section?.id ?? 'none'} style={{ gap: 4 }}>
          {group.section ? (
            renamingSection?.id === group.section.id ? (
              <Card>
                <Field
                  label={text.headingName}
                  value={renamingSection.name}
                  onChangeText={(name) => setRenamingSection({ ...renamingSection, name })}
                  autoFocus
                />
                <Button
                  label={text.save}
                  onPress={() => {
                    if (!renamingSection.name.trim()) return;
                    void commit(renameSection(draft, renamingSection.id, renamingSection.name));
                    setRenamingSection(null);
                  }}
                />
              </Card>
            ) : (
              <Pressable onPress={() => group.section && sectionOptions(group.section)} accessibilityRole="button">
                <Text style={styles.sectionHeading}>{group.section.name} ⋯</Text>
              </Pressable>
            )
          ) : draft.sections.length > 0 ? (
            <Text style={styles.sectionHeading}>{text.withoutHeading}</Text>
          ) : null}
          {group.items.map((item) => (
            <Pressable
              key={item.id}
              style={styles.row}
              onPress={() => setEditing({ item, isNew: false })}
              accessibilityRole="button"
            >
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>
                  {item.number ? `${item.number}  ` : ''}
                  {item.name}
                </Text>
                {item.description ? (
                  <Text style={styles.muted} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
              {item.priceMinor !== null ? (
                <Text style={styles.rowEnd}>
                  {formatMenuPrice(item.priceMinor, restaurant.currency, restaurant.sourceLanguage)}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Button
            kind="link"
            label={`+ ${text.addDish}`}
            onPress={() => setEditing({ item: emptyItem(group.section?.id ?? null), isNew: true })}
          />
        </View>
      ))}

      <Card>
        <Field
          label={text.addHeading}
          value={headingName}
          onChangeText={setHeadingName}
          placeholder={text.headingName}
        />
        <Button
          kind="secondary"
          label={text.add}
          disabled={!headingName.trim()}
          onPress={() => {
            void commit(addSection(draft, headingName).draft);
            setHeadingName('');
          }}
        />
      </Card>

      {editing ? (
        <DishEditor
          restaurant={restaurant}
          menuId={menuId}
          item={editing.item}
          isNew={editing.isNew}
          sections={draft.sections}
          translations={status?.entries[editing.item.id] ?? {}}
          onClose={() => setEditing(null)}
          onSave={async (item) => {
            if (await commit(editing.isNew ? addItem(draft, item) : updateItem(draft, item))) setEditing(null);
          }}
          onDelete={async () => {
            if (await commit(removeItem(draft, editing.item.id))) setEditing(null);
          }}
          onMove={(direction) => void commit(moveItem(draft, editing.item.id, direction))}
          onTranslationsChanged={() => void loadStatus()}
        />
      ) : null}
    </Screen>
  );
}
