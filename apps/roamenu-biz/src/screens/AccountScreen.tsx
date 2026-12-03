import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { AppLanguage } from '../../App';
import { LanguageFlag } from '../../LanguageFlag';
import { LanguagePicker } from '../LanguagePicker';
import type { Restaurant } from '@roamenu/contracts';
import { api } from '../config';
import { manageSubscription, storeAvailable } from '../purchases';
import type { Session } from '../session';
import { errorMessage, format, text } from '../text';
import { Button, Message, Screen, styles } from '../ui';

/**
 * Sign out, and account deletion. The server refuses to delete an account that owns a restaurant
 * (owns_restaurants), so the owner is asked to delete the restaurant and its data first, in one step.
 */
export function AccountScreen({
  session,
  appLanguage,
  restaurant,
  onBack,
}: {
  session: Session;
  appLanguage: AppLanguage;
  restaurant: Restaurant | null;
  onBack: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choosingLanguage, setChoosingLanguage] = useState(false);
  const current = languageOptions.find((option) => option.code === appLanguage.language);

  const deleteEverything = async () => {
    setBusy(true);
    setError('');
    try {
      if (restaurant) {
        const deleted = await api.deleteRestaurant(restaurant.id);
        if (!deleted.ok) return setError(errorMessage(deleted));
      }
      const result = await api.deleteAccount();
      if (result.ok) await session.signOut();
      else setError(errorMessage(result));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    const userId = session.profile?.userId;
    if (!restaurant) {
      Alert.alert(text.deleteAccount, text.deleteAccountConfirm, [
        { text: text.cancel, style: 'cancel' },
        { text: text.delete, style: 'destructive', onPress: () => void deleteEverything() },
      ]);
      return;
    }
    Alert.alert(
      text.deleteAccount,
      `${format(text.deleteAccountWithRestaurant, { name: restaurant.name })} ${text.deleteAccountConfirm}`,
      [
        { text: text.cancel, style: 'cancel' },
        ...(storeAvailable && userId
          ? [{ text: text.manageSubscription, onPress: () => void manageSubscription(userId) }]
          : []),
        {
          text: text.deleteRestaurantAndAccount,
          style: 'destructive' as const,
          onPress: () => void deleteEverything(),
        },
      ],
    );
  };

  return (
    <Screen title={text.account} onBack={onBack}>
      <Text style={styles.body}>{format(text.signedInAs, { name: session.profile?.displayName ?? '' })}</Text>
      <Pressable style={styles.row} onPress={() => setChoosingLanguage(true)} accessibilityRole="button">
        <View style={styles.rowMain}>
          <Text style={styles.muted}>{text.appLanguage}</Text>
          <Text style={styles.rowTitle}>{current?.label ?? appLanguage.language}</Text>
        </View>
        {current ? <LanguageFlag code={current.code} emoji={current.flag} /> : null}
      </Pressable>
      <Button kind="secondary" label={text.signOut} onPress={() => void session.signOut()} />
      <Button kind="danger" label={text.deleteAccount} busy={busy} onPress={confirmDelete} />
      <Message kind="error">{error}</Message>
      {choosingLanguage ? (
        <LanguagePicker
          current={appLanguage.language}
          onClose={() => setChoosingLanguage(false)}
          onChoose={(language) => void appLanguage.changeLanguage(language)}
        />
      ) : null}
    </Screen>
  );
}
