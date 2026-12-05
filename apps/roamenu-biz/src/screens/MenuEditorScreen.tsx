import {
  displayDietaryTags,
  formatMenuPrice,
  type MenuDraft,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuTranslationStatus,
  type RestaurantMenu,
} from '@roamenu/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { dietaryLabel } from '@roamenu/shared-utils/dietary-labels';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, Icon } from '../brand';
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
} from '@roamenu/shared-utils/draft-editing';
import { pickMenuPdf } from '../documents';
import { isPdfTooLarge, maxPdfMegabytes } from '../pdf';
import { pickMenuPhoto } from '../photos';
import { errorMessage, format, text, textLanguage } from '../text';
import {
  Button,
  Card,
  Dock,
  DockAction,
  Field,
  IconButton,
  Loading,
  Message,
  Screen,
  SectionLabel,
  serif,
  styles,
} from '../ui';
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
  /** The draftVersion of the copy on screen; saves are queued so each starts from the previous one's. */
  const draftVersion = useRef(0);
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  const loadDraft = useCallback(async () => {
    const result = await api.getDraft(restaurant.id, menuId);
    if (!result.ok) {
      fail(result);
      return;
    }
    draftVersion.current = result.draftVersion;
    setMenu(result.menu);
    setDraft(result.draft);
  }, [restaurant.id, menuId]);

  const loadStatus = useCallback(async () => {
    const result = await api.getTranslations(restaurant.id, menuId);
    if (result.ok) setStatus(result);
  }, [restaurant.id, menuId]);

  useEffect(() => {
    void (async () => {
      await loadDraft();
      await loadStatus();
    })();
  }, [loadDraft, loadStatus]);

  /**
   * Shows the change at once and saves it; translations are only updated when the owner syncs. When the
   * menu changed on another device (the website, another phone), the newer copy is loaded instead.
   */
  const commit = async (next: MenuDraft): Promise<boolean> => {
    const previous = draft;
    setDraft(next);
    setError('');
    const save = saves.current.then(() => api.saveDraft(restaurant.id, menuId, next, draftVersion.current));
    saves.current = save.catch(() => undefined);
    const result = await save;
    if (!result.ok) {
      if (result.code === 'draft_changed') await loadDraft();
      else setDraft(previous);
      fail(result);
      return false;
    }
    draftVersion.current = result.draftVersion;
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
    draftVersion.current = result.draftVersion;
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

  /** A whole PDF in one go: every page is read at once, so there is no "another page?" step. */
  const scanPdf = async (mode: 'replace' | 'append'): Promise<void> => {
    const picked = await pickMenuPdf();
    if (!picked) return;
    setError('');
    setNotice('');
    if (isPdfTooLarge(picked.size)) {
      setError(errorMessage({ code: 'pdf_too_large', limit: maxPdfMegabytes }));
      return;
    }
    setBusy(text.readingPdf);
    const result = await api.scanPdf(restaurant.id, menuId, picked.uri, mode);
    setBusy(null);
    if (!result.ok) {
      fail(result);
      return;
    }
    draftVersion.current = result.draftVersion;
    setDraft(result.draft);
    onChanged();
    void loadStatus();
    const notes = [format(text.pdfScanned, { count: result.addedItems })];
    if (result.failedPages.length > 0)
      notes.push(format(text.pdfPagesSkipped, { pages: result.failedPages.join(', ') }));
    setNotice(notes.join(' '));
  };

  const startScan = () => {
    const chooseSource = (mode: 'replace' | 'append') =>
      Alert.alert(text.scan, undefined, [
        { text: text.cancel, style: 'cancel' },
        { text: text.takePhoto, onPress: () => void scanPages('camera', mode, null) },
        { text: text.chooseFromLibrary, onPress: () => void scanPages('library', mode, null) },
        { text: text.choosePdf, onPress: () => void scanPdf(mode) },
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

  const statusLine = status
    ? status.toTranslate > 0
      ? format(text.toTranslate, { count: status.toTranslate })
      : text.allTranslated
    : undefined;
  const working = busy !== null;

  return (
    <Screen
      title={menu.name}
      eyebrow={restaurant.name}
      meta={statusLine}
      onBack={onBack}
      action={<IconButton icon="more" label={text.menuOptions} onPress={menuOptions} />}
      dock={
        <Dock>
          <DockAction icon="camera" label={text.scan} onPress={startScan} disabled={working} />
          <DockAction
            icon="sync"
            label={text.sync}
            onPress={() => void sync()}
            disabled={!status || status.toTranslate === 0 || working}
          />
          <DockAction
            icon="send"
            label={text.publish}
            onPress={publish}
            disabled={draft.items.length === 0 || working}
          />
        </Dock>
      }
    >
      {menuName !== null ? (
        <Card>
          <Field label={text.renameMenu} value={menuName} onChangeText={setMenuName} autoFocus />
          <Button label={text.save} onPress={() => void saveMenuName()} />
          <Button kind="link" label={text.cancel} onPress={() => setMenuName(null)} />
        </Card>
      ) : null}

      {status && status.editsNeeded > 0 ? (
        <Text style={styles.muted}>{format(text.editsNeeded, { count: status.editsNeeded })}</Text>
      ) : null}
      {status && status.needsReview > 0 ? (
        <Message kind="warning">{format(text.needsReview, { count: status.needsReview })}</Message>
      ) : null}
      {busy ? <Loading label={busy} /> : null}
      <Message kind="error">{error}</Message>
      {notice ? <Message kind="warning">{notice}</Message> : null}

      {draft.items.length === 0 ? (
        <View style={local.empty}>
          <Text style={styles.body}>{text.emptyMenu}</Text>
          <Button icon="camera" label={text.scan} onPress={startScan} disabled={working} />
        </View>
      ) : null}

      {groupDraft(draft).map((group) => (
        <View key={group.section?.id ?? 'none'}>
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
              <Pressable
                style={local.sectionRow}
                onPress={() => group.section && sectionOptions(group.section)}
                accessibilityRole="button"
              >
                <SectionLabel>{group.section.name}</SectionLabel>
                <Icon name="more" color={colors.muted} />
              </Pressable>
            )
          ) : draft.sections.length > 0 ? (
            <SectionLabel>{text.withoutHeading}</SectionLabel>
          ) : null}
          {group.items.map((item) => (
            <Pressable
              key={item.id}
              style={({ pressed }) => [local.dish, item.isSetMenu && local.setMenu, pressed && styles.rowPressed]}
              onPress={() => setEditing({ item, isNew: false })}
              accessibilityRole="button"
            >
              <View style={local.dishBody}>
                <Text style={[local.dishName, item.isSetMenu && local.setMenuName]}>
                  {item.number ? <Text style={local.dishNumber}>{item.number} </Text> : null}
                  {item.name}
                </Text>
                {item.description ? (
                  <Text style={local.dishDescription} numberOfLines={3}>
                    {item.description}
                  </Text>
                ) : null}
                {item.tags.length > 0 ? (
                  <View style={local.tags}>
                    {displayDietaryTags(item.tags).map((tag) => (
                      <Text key={tag} style={local.tag}>
                        {dietaryLabel(tag, textLanguage())}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
              {item.priceMinor !== null ? (
                <Text style={local.price}>
                  {formatMenuPrice(item.priceMinor, restaurant.currency, restaurant.sourceLanguage)}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Button
            kind="link"
            icon="plus"
            label={text.addDish}
            onPress={() => setEditing({ item: emptyItem(group.section?.id ?? null), isNew: true })}
          />
        </View>
      ))}

      <View style={local.addRow}>
        <TextInput
          style={[styles.input, local.addInput]}
          value={headingName}
          onChangeText={setHeadingName}
          placeholder={text.headingName}
          placeholderTextColor="#94A3B8"
          accessibilityLabel={text.addHeading}
        />
        <Button
          kind="secondary"
          icon="plus"
          label={text.add}
          disabled={!headingName.trim()}
          onPress={() => {
            void commit(addSection(draft, headingName).draft);
            setHeadingName('');
          }}
        />
      </View>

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

const local = StyleSheet.create({
  empty: { gap: 14, paddingVertical: 8 },
  sectionRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 },
  dish: {
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 16,
  },
  // A set menu heads the dishes it covers, as in Roamenu: a tinted band with an accent edge.
  setMenu: { backgroundColor: '#EEF6F6', borderStartColor: colors.teal, borderStartWidth: 4, paddingHorizontal: 12 },
  setMenuName: { color: colors.tealDark, fontFamily: serif, fontSize: 19, fontWeight: '400' },
  dishBody: { flex: 1, gap: 4 },
  dishName: { color: colors.ink, fontSize: 17, fontWeight: '600', lineHeight: 23 },
  dishNumber: { color: colors.muted, fontWeight: '500' },
  dishDescription: { color: colors.inkSoft, fontSize: 14.5, lineHeight: 21 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: {
    backgroundColor: '#F4F1E8',
    borderRadius: 10,
    color: '#5B4A1D',
    fontSize: 12,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  price: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  addRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 8 },
  addInput: { flex: 1 },
});
