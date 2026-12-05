import { isMenuScanLanguage, type MenuScanLanguage, type Restaurant } from '@roamenu/contracts';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { LanguagePicker } from '../LanguagePicker';
import { api } from '../config';
import { errorMessage, text, textLanguage } from '../text';
import { Button, Field, ListRow, Message, Screen, styles } from '../ui';
import { Text } from 'react-native';

export function CreateRestaurantScreen({
  onCreated,
  onAccount,
}: {
  onCreated: (restaurant: Restaurant) => void;
  onAccount: () => void;
}) {
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<MenuScanLanguage | null>(null);
  /** The searchable language list is open. */
  const [picking, setPicking] = useState(false);
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Set when the account must confirm its email first; offers to send the link again. */
  const [needsEmail, setNeedsEmail] = useState(false);
  const [notice, setNotice] = useState('');
  const chosen = languageOptions.find((option) => option.code === language);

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
      <ListRow
        icon="globe"
        title={chosen ? `${chosen.flag} ${chosen.label}` : text.chooseLanguage}
        hint={`${text.menuLanguage} · ${text.menuLanguageHint}`}
        onPress={() => setPicking(true)}
      />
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
      {picking ? (
        <LanguagePicker
          title={text.menuLanguage}
          current={language}
          onChoose={(code) => {
            if (isMenuScanLanguage(code)) setLanguage(code);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </Screen>
  );
}
