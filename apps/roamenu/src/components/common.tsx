import {
  ActivityIndicator,
  I18nManager,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { G, Path, Rect, Svg } from 'react-native-svg';
import { styles } from '../styles';

export function CenteredState({ text }: { text: string }) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.centered}>
        <ActivityIndicator color="#007C83" />
        <Text style={styles.subtitle}>{text}</Text>
      </View>
    </SafeAreaView>
  );
}

type HowItWorksText = Record<
  | 'howItWorksCapture'
  | 'howItWorksCaptureHint'
  | 'howItWorksUnderstand'
  | 'howItWorksUnderstandHint'
  | 'howItWorksChoose'
  | 'howItWorksChooseHint',
  string
>;

/** Three numbered steps, separated by hairlines. */
export function HowItWorksPreview({ text }: { text: HowItWorksText }) {
  const steps = [
    { number: '01', title: text.howItWorksCapture, hint: text.howItWorksCaptureHint },
    { number: '02', title: text.howItWorksUnderstand, hint: text.howItWorksUnderstandHint },
    { number: '03', title: text.howItWorksChoose, hint: text.howItWorksChooseHint },
  ];

  return (
    <View>
      {steps.map((step) => (
        <View key={step.number} style={styles.step}>
          <Text style={styles.stepNumber}>{step.number}</Text>
          <View style={styles.stepText}>
            <Text style={styles.stepTitle}>{step.title}</Text>
            <Text style={styles.stepHint}>{step.hint}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const iconPaths = {
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z'],
  photos: [
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    'M21 16l-5-5-8 8',
    'M10.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z',
  ],
  back: ['M15 5l-7 7 7 7'],
  user: ['M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z', 'M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  share: ['M12 3v12', 'M7 8l5-5 5 5', 'M5 13v7h14v-7'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2v2h-2z', 'M18 18h2v2h-2z', 'M14 20h2'],
  plus: ['M12 5v14', 'M5 12h14'],
  check: ['M5 12l5 5 9-10'],
  speaker: ['M4 10v4h4l5 4V6l-5 4z', 'M16 9a4 4 0 0 1 0 6'],
  chevron: ['M9 5l7 7-7 7'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
  image: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 15l5-4 4 3 3-2 6 5'],
  // A bowl in a magnifier: look up photos of this dish.
  dishSearch: ['M16.5 10a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0z', 'M15 15l5.5 5.5', 'M6.5 9.5h7a3.5 3.5 0 0 1-7 0z'],
} as const;

export type IconName = keyof typeof iconPaths;
const mirroredIcons = new Set<IconName>(['back', 'chevron']);

/** Line icons drawn on a 24-point grid, in the current text colour. */
export function Icon({ name, size = 20, color = '#102A2E' }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      // Arrows point the way the text reads, so they mirror in right-to-left languages.
      style={I18nManager.isRTL && mirroredIcons.has(name) ? { transform: [{ scaleX: -1 }] } : undefined}
    >
      {iconPaths[name].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

export function PencilIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityLabel="Edit">
      <Path
        d="m4 16.5-.75 3.25L6.5 19 17.75 7.75l-3.25-3.25L3.25 15.75"
        stroke="#007C83"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="m13.5 5.5 3.25 3.25M4 19.75l3.25-.75"
        stroke="#F2B84B"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function RoamenuLogo({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.logoRow, compact && styles.compactLogoRow]} accessible accessibilityLabel="Roamenu">
      <AppMark size={compact ? 30 : 38} />
      <View style={styles.logoType}>
        <Text style={[styles.logoName, compact && styles.compactLogoName]}>ROAMENU</Text>
      </View>
    </View>
  );
}

// The app icon (assets/icon.svg): crossed fork and chopsticks inside scanner corners.
const forkParts = (
  <>
    <Rect x="447" y="232" width="34" height="170" rx="17" />
    <Rect x="495" y="232" width="34" height="170" rx="17" />
    <Rect x="543" y="232" width="34" height="170" rx="17" />
    <Path d="M447 380h130v14c0 58-28 96-65 96s-65-38-65-96z" />
    <Path d="M494 470h36l8 330a26 26 0 0 1-52 0z" />
  </>
);

export function AppMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Rect width="1024" height="1024" rx="230" fill="#FFF4D6" />
      <G fill="none" stroke="#F2B84B" strokeWidth={44} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M188 330V248a60 60 0 0 1 60-60h82" />
        <Path d="M694 188h82a60 60 0 0 1 60 60v82" />
        <Path d="M836 694v82a60 60 0 0 1-60 60h-82" />
        <Path d="M330 836h-82a60 60 0 0 1-60-60v-82" />
      </G>
      <G transform="rotate(32 512 560)" fill="#004F54">
        <Path d="M459 222h40l-11 600a9 9 0 0 1-18 0z" />
        <Path d="M525 222h40l-20 600a9 9 0 0 1-18 0z" />
      </G>
      {/* A cream outline under the fork separates it from the chopsticks. */}
      <G transform="rotate(-32 512 560)" fill="#FFF4D6" stroke="#FFF4D6" strokeWidth={18} strokeLinejoin="round">
        {forkParts}
      </G>
      <G transform="rotate(-32 512 560)" fill="#007C83">
        {forkParts}
      </G>
    </Svg>
  );
}

/** Shown in development builds started without EXPO_PUBLIC_API_URL. */
export function MissingApiUrl() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.centered, { padding: 24 }]}>
        <Text style={styles.cardTitle}>EXPO_PUBLIC_API_URL is not set</Text>
        <Text style={styles.subtitle}>
          Add it to apps/roamenu/.env.local, for example http://192.168.1.10:3001 (your computer&apos;s address and the
          website&apos;s port), then restart Metro.
        </Text>
      </View>
    </SafeAreaView>
  );
}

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
  senyera: { borderRadius: 2, height: 15, marginRight: 12, overflow: 'hidden', width: 22 },
  stripe: { flex: 1 },
});
