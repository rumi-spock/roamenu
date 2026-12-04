import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Linking, Share, Text, View } from 'react-native';
import { Rect, Svg } from 'react-native-svg';
import type { Restaurant } from '@roamenu/contracts';
import { guestMenuUrl } from '../config';
import { languageOptions } from '@roamenu/shared-utils/translations';
import { printableQrHtml, qrMatrix, type PrintedFlag } from '../qr';
import { text, textFor } from '../text';
import { Button, Card, Message, Screen, colors, styles } from '../ui';

/** The printed card speaks to guests, not the owner: the menu's language, then English for everyone else. */
function guestCaptions(menuLanguage: string): string[] {
  const own = textFor(menuLanguage).qrCaption;
  const english = textFor('en').qrCaption;
  return own === english ? [english] : [own, english];
}

/** The restaurant's languages for the card: the menu's own first, then the guest languages. */
function cardFlags(restaurant: Restaurant): PrintedFlag[] {
  return [restaurant.sourceLanguage, ...restaurant.guestLanguages].flatMap((code) => {
    const option = languageOptions.find((entry) => entry.code === code);
    return option ? [{ code, emoji: option.flag }] : [];
  });
}

export function QrScreen({ restaurant, onBack }: { restaurant: Restaurant; onBack: () => void }) {
  const url = guestMenuUrl(restaurant.id);
  const matrix = useMemo(() => qrMatrix(url), [url]);
  const [error, setError] = useState('');

  const print = async () => {
    try {
      const html = await printableQrHtml({
        restaurantName: restaurant.name,
        url,
        captions: guestCaptions(restaurant.sourceLanguage),
        flags: cardFlags(restaurant),
      });
      // A4 in points.
      const { uri } = await Print.printToFileAsync({
        html,
        width: 595,
        height: 842,
        margins: { left: 0, top: 0, right: 0, bottom: 0 },
      });
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      else await Print.printAsync({ uri });
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : String(printError));
    }
  };

  return (
    <Screen title={text.qrCode} onBack={onBack}>
      <Card>
        <View style={{ alignItems: 'center', gap: 12 }}>
          <Text style={styles.subtitle}>{restaurant.name}</Text>
          {matrix ? (
            <Svg
              width={260}
              height={260}
              viewBox={`0 0 ${matrix.size + 8} ${matrix.size + 8}`}
              accessibilityLabel={url}
            >
              <Rect x={0} y={0} width={matrix.size + 8} height={matrix.size + 8} fill="#FFFFFF" />
              {matrix.dark.map((dark, index) =>
                dark ? (
                  <Rect
                    key={index}
                    x={(index % matrix.size) + 4}
                    y={Math.floor(index / matrix.size) + 4}
                    width={1}
                    height={1}
                    fill={colors.ink}
                  />
                ) : null,
              )}
            </Svg>
          ) : null}
          <Text style={styles.muted} selectable>
            {url}
          </Text>
        </View>
      </Card>
      <Text style={styles.muted}>{text.qrHint}</Text>
      <View style={styles.buttons}>
        <Button icon="print" label={text.printQr} onPress={() => void print()} />
        <Button
          kind="secondary"
          icon="share"
          label={text.shareLink}
          onPress={() => void Share.share({ message: url, url })}
        />
        <Button kind="secondary" icon="globe" label={text.openGuestPage} onPress={() => void Linking.openURL(url)} />
      </View>
      <Message kind="error">{error}</Message>
    </Screen>
  );
}
