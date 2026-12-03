import type { MenuScanLanguage } from '@roamenu/contracts';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LanguageFlag } from '../../LanguageFlag';
import type { RestaurantDetails } from '../api';
import { api } from '../config';
import { errorMessage, format, text } from '../text';
import { Button, Message, Screen, styles } from '../ui';
import { colors, Icon } from '../brand';

export function LanguagesScreen({
  details,
  onSaved,
  onBack,
}: {
  details: RestaurantDetails;
  onSaved: () => void;
  onBack: () => void;
}) {
  const { restaurant, access } = details;
  const [chosen, setChosen] = useState<MenuScanLanguage[]>(restaurant.guestLanguages);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const limit = access.guestLanguageLimit;
  const source = languageOptions.find((option) => option.code === restaurant.sourceLanguage);

  const toggle = (code: MenuScanLanguage) =>
    setChosen((current) =>
      current.includes(code)
        ? current.filter((entry) => entry !== code)
        : current.length < limit
          ? [...current, code]
          : current,
    );

  const save = async () => {
    setBusy(true);
    const result = await api.updateRestaurant(restaurant.id, { guestLanguages: chosen });
    setBusy(false);
    if (result.ok) onSaved();
    else setError(errorMessage(result));
  };

  return (
    <Screen title={text.guestLanguages} onBack={onBack}>
      <Text style={styles.muted}>
        {format(text.languagesHint, { source: source?.label ?? restaurant.sourceLanguage, limit })}
      </Text>
      <Text style={styles.body}>{format(text.languagesChosen, { count: chosen.length, limit })}</Text>
      {restaurant.guestLanguages.length > limit ? (
        <Message kind="warning">{format(text.languagesOverPlan, { limit })}</Message>
      ) : null}
      {details.usage.periodEndsAt ? (
        <Text style={styles.muted}>
          {format(text.languageChangesLeft, {
            used: details.usage.languageChangesUsed,
            limit: details.usage.languageChangesLimit,
          })}
        </Text>
      ) : null}
      <View>
        {languageOptions
          .filter((option) => option.code !== restaurant.sourceLanguage)
          .map((option) => {
            const code = option.code as MenuScanLanguage;
            const selected = chosen.includes(code);
            return (
              <Pressable
                key={code}
                style={styles.row}
                onPress={() => toggle(code)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
              >
                <LanguageFlag code={code} emoji={option.flag} />
                <Text style={[styles.rowTitle, styles.rowMain]}>{option.label}</Text>
                {selected ? <Icon name="check" color={colors.teal} /> : null}
              </Pressable>
            );
          })}
      </View>
      <Message kind="error">{error}</Message>
      <Button label={text.save} busy={busy} onPress={() => void save()} />
    </Screen>
  );
}
