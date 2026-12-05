import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import type { RestaurantDetails } from '../api';
import { api } from '../config';
import { errorMessage, format, formatDate, text } from '../text';
import { Button, ListRow, Message, Screen, SectionLabel } from '../ui';

type Props = {
  details: RestaurantDetails;
  onChanged: () => void;
  onDeleted: () => void;
  /** Opens a menu; null opens the restaurant's only menu, creating it the first time. */
  openMenu: (menuId: string | null) => void;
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
  const { restaurant, menus, usage } = details;
  const [error, setError] = useState('');
  const source = languageOptions.find((option) => option.code === restaurant.sourceLanguage);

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

      {menus.length > 1 ? (
        <>
          {/* Older restaurants can have several menus; new ones have one, with headings inside it. */}
          <SectionLabel>{text.menus}</SectionLabel>
          <View>
            {menus.map((menu) => (
              <ListRow key={menu.id} icon="list" title={menu.name} onPress={() => openMenu(menu.id)} />
            ))}
          </View>
        </>
      ) : (
        <ListRow
          icon="list"
          title={text.yourMenu}
          hint={menus[0] ? formatDate(menus[0].updatedAt) : text.uploadMenuTitle}
          onPress={() => openMenu(menus[0]?.id ?? null)}
        />
      )}
      <Message kind="error">{error}</Message>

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
  settings: { marginTop: 12 },
});
