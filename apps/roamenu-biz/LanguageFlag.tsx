import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

/**
 * The flag for a language option. Phones have no emoji for the Catalan senyera (they show a black
 * flag), so it is drawn: nine stripes, alternating yellow and red.
 */
export function LanguageFlag({ code, emoji, style }: { code: string; emoji: string; style?: StyleProp<TextStyle> }) {
  if (code !== 'ca') return <Text style={style}>{emoji}</Text>;
  return (
    <View style={flagStyles.senyera} accessibilityLabel="Senyera">
      {Array.from({ length: 9 }, (_, index) => (
        <View key={index} style={[flagStyles.stripe, { backgroundColor: index % 2 === 0 ? '#FCDD09' : '#DA121A' }]} />
      ))}
    </View>
  );
}

const flagStyles = StyleSheet.create({
  senyera: { borderRadius: 2, height: 15, overflow: 'hidden', width: 22 },
  stripe: { flex: 1 },
});
