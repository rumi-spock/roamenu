import { ActivityIndicator, SafeAreaView, Text, View } from 'react-native';
import { Circle, G, Path, Rect, Svg } from 'react-native-svg';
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
  | 'chooseConfidence'
  | 'howItWorksCapture'
  | 'howItWorksCaptureHint'
  | 'howItWorksUnderstand'
  | 'howItWorksUnderstandHint'
  | 'howItWorksChoose'
  | 'howItWorksChooseHint',
  string
>;

export function HowItWorksPreview({ text }: { text: HowItWorksText }) {
  const steps = [
    { number: '1', title: text.howItWorksCapture, hint: text.howItWorksCaptureHint },
    { number: '2', title: text.howItWorksUnderstand, hint: text.howItWorksUnderstandHint },
    { number: '3', title: text.howItWorksChoose, hint: text.howItWorksChooseHint },
  ];

  return (
    <View style={styles.howItWorksCard}>
      <View style={styles.howItWorksSteps}>
        {steps.map((step) => (
          <View key={step.number} style={styles.howItWorksStep}>
            <View style={styles.howItWorksNumber}>
              <Text style={styles.howItWorksNumberText}>{step.number}</Text>
            </View>
            <View style={styles.howItWorksStepText}>
              <Text style={styles.howItWorksStepTitle}>{step.title}</Text>
              <Text style={styles.howItWorksStepHint}>{step.hint}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function AccountIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 64 64" fill="none">
      <Circle cx="32" cy="32" r="24" fill="#FFF4D6" stroke="#007C83" strokeWidth="2.5" />
      <Circle cx="32" cy="23.5" r="8" fill="#F2B84B" stroke="#005E63" strokeWidth="2.5" />
      <Path
        d="M15.5 50c1.75-10.25 8.75-15.5 16.5-15.5S46.75 39.75 48.5 50"
        fill="#E6F2F3"
        stroke="#007C83"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <Path
        d="M22.5 42.5c2.75-2.25 5.9-3.25 9.5-3.25s6.75 1 9.5 3.25"
        stroke="#F2B84B"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export type ViewIconMode = 'list' | 'image';

export function CardsViewIcon({ mode, color }: { mode: ViewIconMode; color: string }) {
  return mode === 'list' ? (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="5" width="13" height="14" rx="3" stroke={color} strokeWidth="2" />
      <Path d="M8 9h5M8 13h5M8 16h3M17 8h2v11" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ) : (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="7" width="13" height="12" rx="3" stroke={color} strokeWidth="2" />
      <Path
        d="m7 16 3-3 2 2 2-2 3 3M7 5h10a3 3 0 0 1 3 3v8"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
