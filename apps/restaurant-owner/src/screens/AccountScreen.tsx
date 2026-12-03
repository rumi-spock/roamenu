import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { api } from '../config';
import type { Session } from '../session';
import { errorMessage, format, text } from '../text';
import { Button, Message, Screen, styles } from '../ui';

export function AccountScreen({ session, onBack }: { session: Session; onBack: () => void }) {
  const [error, setError] = useState('');

  const deleteAccount = () =>
    Alert.alert(text.deleteAccount, text.deleteAccountConfirm, [
      { text: text.cancel, style: 'cancel' },
      {
        text: text.delete,
        style: 'destructive',
        onPress: () =>
          void api.deleteAccount().then((result) => {
            // The server refuses while the account owns a restaurant (owns_restaurants).
            if (result.ok) void session.signOut();
            else setError(errorMessage(result));
          }),
      },
    ]);

  return (
    <Screen title={text.account} onBack={onBack}>
      <Text style={styles.body}>{format(text.signedInAs, { name: session.profile?.displayName ?? '' })}</Text>
      <Button kind="secondary" label={text.signOut} onPress={() => void session.signOut()} />
      <Button kind="danger" label={text.deleteAccount} onPress={deleteAccount} />
      <Message kind="error">{error}</Message>
    </Screen>
  );
}
