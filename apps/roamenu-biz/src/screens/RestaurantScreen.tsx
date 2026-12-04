import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RestaurantDetails } from '../api';
import { api } from '../config';
import { pickMenuPdf } from '../documents';
import { isPdfTooLarge, maxPdfMegabytes, menuNameFromFileName } from '../pdf';
import { errorMessage, format, formatDate, text } from '../text';
import { Button, ListRow, Loading, Message, Screen, SectionLabel, styles } from '../ui';

type Props = {
  details: RestaurantDetails;
  onChanged: () => void;
  onDeleted: () => void;
  openMenu: (menuId: string) => void;
  openLanguages: () => void;
  openQr: () => void;
  openAccount: () => void;
  openSubscription: () => void;
};

function planLine(details: RestaurantDetails): string {
  const { access } = details;
  const endsAt = access.endsAt ? new Date(Date.parse(access.endsAt)) : null;
  if (access.status === 'trial') return format(text.planTrial, { date: formatDate(access.endsAt) });
  if (access.status === 'active') return format(text.planActive, { date: formatDate(access.endsAt) });
  if (access.status === 'grace' && endsAt) {
    return format(text.planGrace, {
      date: formatDate(new Date(endsAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()),
    });
  }
  // Restaurants are deleted 60 days after the trial or subscription ends.
  const deletion = endsAt ? new Date(endsAt.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString() : null;
  return deletion
    ? `${text.planOffline} ${format(text.planOfflineDeletion, { date: formatDate(deletion) })}`
    : text.planOffline;
}

export function RestaurantScreen({
  details,
  onChanged,
  onDeleted,
  openMenu,
  openLanguages,
  openQr,
  openAccount,
  openSubscription,
}: Props) {
  const { restaurant, menus, usage, access } = details;
  const [menuName, setMenuName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState('');
  const canChange = access.status === 'trial' || access.status === 'active';
  const source = languageOptions.find((option) => option.code === restaurant.sourceLanguage);

  const addMenu = async () => {
    if (!menuName.trim()) return;
    setBusy(true);
    const result = await api.createMenu(restaurant.id, menuName.trim());
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result));
      return;
    }
    setMenuName('');
    setError('');
    onChanged();
    openMenu(result.menu.id);
  };

  /** New menus from a PDF: the website splits it into food, drinks, specials… when it holds several. */
  const importPdf = async () => {
    const picked = await pickMenuPdf();
    if (!picked) return;
    setError('');
    setNotice('');
    if (isPdfTooLarge(picked.size)) {
      setError(errorMessage({ code: 'pdf_too_large', limit: maxPdfMegabytes }));
      return;
    }
    setImporting(true);
    const result = await api.importPdf(restaurant.id, picked.uri, menuNameFromFileName(picked.name));
    setImporting(false);
    if (!result.ok) {
      setError(errorMessage(result));
      return;
    }
    onChanged();
    const notes = [
      format(text.importPdfDone, { count: result.addedItems, names: result.menus.map((menu) => menu.name).join(', ') }),
    ];
    if (result.failedPages.length > 0)
      notes.push(format(text.pdfPagesSkipped, { pages: result.failedPages.join(', ') }));
    setNotice(notes.join(' '));
  };

  const move = async (index: number, direction: -1 | 1) => {
    const ids = menus.map((menu) => menu.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target] as string, ids[index] as string];
    const result = await api.reorderMenus(restaurant.id, ids);
    if (result.ok) onChanged();
    else setError(errorMessage(result));
  };

  const confirmDelete = () =>
    Alert.alert(text.deleteRestaurant, format(text.deleteRestaurantConfirm, { name: restaurant.name }), [
      { text: text.cancel, style: 'cancel' },
      {
        text: text.delete,
        style: 'destructive',
        onPress: () =>
          void api
            .deleteRestaurant(restaurant.id)
            .then((result) => (result.ok ? onDeleted() : setError(errorMessage(result)))),
      },
    ]);

  const usageLine = usage.periodEndsAt
    ? format(text.usage, {
        uploadsUsed: usage.uploadsUsed,
        uploadsLimit: usage.uploadsLimit,
        editsUsed: usage.editsUsed,
        editsLimit: usage.editsLimit,
        languageChangesUsed: usage.languageChangesUsed,
        languageChangesLimit: usage.languageChangesLimit,
        date: formatDate(usage.periodEndsAt),
      })
    : null;

  return (
    <Screen title={restaurant.name} meta={planLine(details)} onAccount={openAccount}>
      {usageLine ? <Message kind="warning">{usageLine}</Message> : null}

      <SectionLabel>{text.menus}</SectionLabel>
      <View>
        {menus.length === 0 ? <Text style={styles.muted}>{text.noMenus}</Text> : null}
        {menus.map((menu, index) => (
          <ListRow
            key={menu.id}
            icon="list"
            title={menu.name}
            onPress={() => openMenu(menu.id)}
            end={
              menus.length > 1 && canChange ? (
                <View style={local.reorder}>
                  <Button kind="link" label="↑" onPress={() => void move(index, -1)} disabled={index === 0} />
                  <Button
                    kind="link"
                    label="↓"
                    onPress={() => void move(index, 1)}
                    disabled={index === menus.length - 1}
                  />
                </View>
              ) : undefined
            }
          />
        ))}
      </View>
      {canChange ? (
        <View style={local.addRow}>
          <TextInput
            style={[styles.input, local.addInput]}
            value={menuName}
            onChangeText={setMenuName}
            placeholder={text.menuNamePlaceholder}
            placeholderTextColor="#94A3B8"
            accessibilityLabel={text.addMenu}
            returnKeyType="done"
            onSubmitEditing={() => void addMenu()}
          />
          <Button
            kind="secondary"
            icon="plus"
            label={text.add}
            busy={busy}
            onPress={() => void addMenu()}
            disabled={!menuName.trim()}
          />
        </View>
      ) : null}
      {canChange ? (
        <ListRow
          icon="document"
          title={text.importPdf}
          hint={text.importPdfHint}
          onPress={importing ? undefined : () => void importPdf()}
        />
      ) : null}
      {importing ? <Loading label={text.readingPdf} /> : null}
      <Message kind="error">{error}</Message>
      <Message kind="warning">{notice}</Message>

      <View style={local.settings}>
        <ListRow
          icon="globe"
          title={text.guestLanguages}
          hint={format(text.guestLanguagesSummary, {
            count: restaurant.guestLanguages.length,
            source: source?.label ?? restaurant.sourceLanguage,
          })}
          onPress={openLanguages}
        />
        <ListRow icon="qr" title={text.qrCode} onPress={openQr} />
        <ListRow icon="card" title={text.subscription} onPress={openSubscription} />
      </View>

      <Button kind="quietDanger" label={text.deleteRestaurant} onPress={confirmDelete} />
    </Screen>
  );
}

const local = StyleSheet.create({
  reorder: { flexDirection: 'row', gap: 10 },
  addRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  addInput: { flex: 1 },
  settings: { marginTop: 12 },
});
