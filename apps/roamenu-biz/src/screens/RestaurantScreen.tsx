import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { RestaurantDetails } from '../api';
import { api } from '../config';
import { errorMessage, format, formatDate, text } from '../text';
import { Button, Card, Field, Message, Screen, styles } from '../ui';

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

  return (
    <Screen title={restaurant.name} action={<Button kind="link" label={text.account} onPress={openAccount} />}>
      <Card>
        <Text style={styles.body}>{planLine(details)}</Text>
        {usage.periodEndsAt ? (
          <Text style={styles.muted}>
            {format(text.usage, {
              uploadsUsed: usage.uploadsUsed,
              uploadsLimit: usage.uploadsLimit,
              editsUsed: usage.editsUsed,
              editsLimit: usage.editsLimit,
              languageChangesUsed: usage.languageChangesUsed,
              languageChangesLimit: usage.languageChangesLimit,
              date: formatDate(usage.periodEndsAt),
            })}
          </Text>
        ) : null}
        <Button kind="secondary" label={text.subscription} onPress={openSubscription} />
      </Card>

      <Text style={styles.sectionHeading}>{text.menus}</Text>
      {menus.length === 0 ? <Text style={styles.muted}>{text.noMenus}</Text> : null}
      <View>
        {menus.map((menu, index) => (
          <View key={menu.id} style={styles.row}>
            <Pressable style={styles.rowMain} onPress={() => openMenu(menu.id)} accessibilityRole="button">
              <Text style={styles.rowTitle}>{menu.name}</Text>
            </Pressable>
            {menus.length > 1 && canChange ? (
              <>
                <Button kind="link" label="↑" onPress={() => void move(index, -1)} disabled={index === 0} />
                <Button
                  kind="link"
                  label="↓"
                  onPress={() => void move(index, 1)}
                  disabled={index === menus.length - 1}
                />
              </>
            ) : null}
          </View>
        ))}
      </View>
      {canChange ? (
        <View style={{ gap: 8 }}>
          <Field
            label={text.addMenu}
            value={menuName}
            onChangeText={setMenuName}
            placeholder={text.menuNamePlaceholder}
          />
          <Button
            kind="secondary"
            label={text.add}
            busy={busy}
            onPress={() => void addMenu()}
            disabled={!menuName.trim()}
          />
        </View>
      ) : null}
      <Message kind="error">{error}</Message>

      <Pressable style={styles.row} onPress={openLanguages} accessibilityRole="button">
        <View style={styles.rowMain}>
          <Text style={styles.rowTitle}>{text.guestLanguages}</Text>
          <Text style={styles.muted}>
            {format(text.guestLanguagesSummary, {
              count: restaurant.guestLanguages.length,
              source: source?.label ?? restaurant.sourceLanguage,
            })}
          </Text>
        </View>
        <Text style={styles.rowEnd}>›</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={openQr} accessibilityRole="button">
        <Text style={[styles.rowTitle, styles.rowMain]}>{text.qrCode}</Text>
        <Text style={styles.rowEnd}>›</Text>
      </Pressable>

      <Button kind="danger" label={text.deleteRestaurant} onPress={confirmDelete} />
    </Screen>
  );
}
