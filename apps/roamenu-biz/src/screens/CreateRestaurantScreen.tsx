import { isMenuScanLanguage, type MenuScanLanguage, type Restaurant } from '@roamenu/contracts';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LanguageFlag } from '../../LanguageFlag';
import { api } from '../config';
import { errorMessage, text, textLanguage } from '../text';
import { Button, Field, Message, Screen, styles } from '../ui';
import { colors, Icon } from '../brand';

export function CreateRestaurantScreen({
  onCreated,
  onAccount,
}: {
  onCreated: (restaurant: Restaurant) => void;
  onAccount: () => void;
}) {
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<MenuScanLanguage | null>(null);
  const [search, setSearch] = useState('');
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Set when the account must confirm its email first; offers to send the link again. */
  const [needsEmail, setNeedsEmail] = useState(false);
  const [notice, setNotice] = useState('');
  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return languageOptions.filter(
      (option) => !query || option.label.toLocaleLowerCase().includes(query) || option.code.includes(query),
    );
  }, [search]);

  const create = async () => {
    if (!name.trim() || !language) {
      setError(text.nameRequired);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const result = await api.createRestaurant({
      name: name.trim(),
      sourceLanguage: language,
      currency: currency.trim().toUpperCase() || null,
      interfaceLanguage: textLanguage(),
    });
    setBusy(false);
    if (result.ok) {
      onCreated(result.restaurant);
      return;
    }
    setNeedsEmail(result.code === 'email_not_verified');
    setError(
      result.code === 'email_not_verified' && !result.emailSent ? text.confirmEmailNeeded : errorMessage(result),
    );
  };

  const resendLink = async () => {
    setBusy(true);
    setError('');
    const result = await api.sendEmailVerification(textLanguage());
    setBusy(false);
    if (!result.ok) setError(errorMessage(result));
    else if (result.verified) setNeedsEmail(false);
    else setNotice(text.confirmEmailSent);
  };

  return (
    <Screen title={text.createRestaurantTitle} eyebrow={text.appName} meta={text.trialNote} onAccount={onAccount}>
      <Field label={text.restaurantName} value={name} onChangeText={setName} placeholder="Casa Verde" />
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>{text.menuLanguage}</Text>
        <Text style={styles.muted}>{text.menuLanguageHint}</Text>
      </View>
      <Field label={text.searchLanguages} value={search} onChangeText={setSearch} autoCorrect={false} />
      <View>
        {matches.map((option) => {
          if (!isMenuScanLanguage(option.code)) return null;
          const code = option.code;
          const selected = language === code;
          return (
            <Pressable
              key={code}
              onPress={() => setLanguage(code)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[styles.row, selected && { backgroundColor: 'rgba(0, 124, 131, 0.1)' }]}
            >
              <LanguageFlag code={code} emoji={option.flag} />
              <Text style={[styles.rowTitle, styles.rowMain]}>{option.label}</Text>
              {selected ? <Icon name="check" color={colors.teal} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Field
        label={text.currency}
        value={currency}
        onChangeText={setCurrency}
        autoCapitalize="characters"
        maxLength={3}
      />
      <Message kind="error">{error}</Message>
      <Message kind="warning">{notice}</Message>
      <Text style={styles.muted}>{text.trialNote}</Text>
      <Button label={text.createRestaurant} busy={busy} onPress={() => void create()} />
      {needsEmail ? (
        <Button label={text.resendConfirmEmail} kind="secondary" busy={busy} onPress={() => void resendLink()} />
      ) : null}
    </Screen>
  );
}
