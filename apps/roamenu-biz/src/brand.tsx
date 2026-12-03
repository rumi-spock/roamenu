import { I18nManager, StyleSheet, Text, View } from 'react-native';
import { G, Path, Rect, Svg } from 'react-native-svg';

// Roamenu's palette, type and line icons, as in apps/roamenu/src/styles.ts and components/common.tsx,
// so the two apps look like one family. Roamenu Biz's own mark is Roamenu's turned around: the same
// fork, chopsticks and gold scan corners on dark teal (assets/icon.svg).

export const colors = {
  teal: '#007C83',
  tealDark: '#004F54',
  tealInk: '#005E63',
  tealMist: '#E6F2F3',
  tealLight: '#7FC4C8',
  gold: '#F2B84B',
  goldDark: '#8A6D2B',
  cream: '#FFF4D6',
  creamSoft: '#FFF8E6',
  ink: '#102A2E',
  inkSoft: '#33494C',
  muted: '#5A6E71',
  line: '#E2E8EC',
  white: '#FFFFFF',
  danger: '#B3261E',
  dangerSoft: '#FDECEA',
};

const forkParts = (
  <>
    <Rect x="447" y="232" width="34" height="170" rx="17" />
    <Rect x="495" y="232" width="34" height="170" rx="17" />
    <Rect x="543" y="232" width="34" height="170" rx="17" />
    <Path d="M447 380h130v14c0 58-28 96-65 96s-65-38-65-96z" />
    <Path d="M494 470h36l8 330a26 26 0 0 1-52 0z" />
  </>
);

/** The app icon, drawn: for headers and the sign-in screen. */
export function BizMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Rect width="1024" height="1024" rx="230" fill={colors.tealDark} />
      <G fill="none" stroke={colors.gold} strokeWidth={44} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M188 330V248a60 60 0 0 1 60-60h82" />
        <Path d="M694 188h82a60 60 0 0 1 60 60v82" />
        <Path d="M836 694v82a60 60 0 0 1-60 60h-82" />
        <Path d="M330 836h-82a60 60 0 0 1-60-60v-82" />
      </G>
      <G transform="rotate(32 512 560)" fill={colors.tealLight}>
        <Path d="M459 222h40l-11 600a9 9 0 0 1-18 0z" />
        <Path d="M525 222h40l-20 600a9 9 0 0 1-18 0z" />
      </G>
      {/* A dark outline under the fork separates it from the chopsticks. */}
      <G
        transform="rotate(-32 512 560)"
        fill={colors.tealDark}
        stroke={colors.tealDark}
        strokeWidth={18}
        strokeLinejoin="round"
      >
        {forkParts}
      </G>
      <G transform="rotate(-32 512 560)" fill={colors.cream}>
        {forkParts}
      </G>
    </Svg>
  );
}

/** The mark and the ROAMENU wordmark, with a gold BIZ tag. Compact in the top bar. */
export function BizLogo({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[logoStyles.row, compact && logoStyles.compactRow]} accessible accessibilityLabel="Roamenu Biz">
      <BizMark size={compact ? 30 : 38} />
      <Text style={[logoStyles.name, compact && logoStyles.compactName]}>ROAMENU</Text>
      <Text style={[logoStyles.tag, compact && logoStyles.compactTag]}>BIZ</Text>
    </View>
  );
}

const logoStyles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  compactRow: { gap: 8 },
  name: { color: colors.tealDark, fontSize: 20, fontWeight: '700', letterSpacing: 3 },
  compactName: { fontSize: 13, letterSpacing: 2.5 },
  tag: {
    backgroundColor: colors.gold,
    borderRadius: 5,
    color: colors.ink,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  compactTag: { fontSize: 9, paddingHorizontal: 4 },
});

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
  chevron: ['M9 5l7 7-7 7'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
  globe: [
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
    'M3 12h18',
    'M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  ],
  sync: ['M20 11a8 8 0 0 0-14.3-4.9L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.3 4.9L20 16', 'M20 20v-4h-4'],
  send: ['M4 12l16-8-6 16-3-7z', 'M11 13l9-9'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  card: ['M3 6h18v12H3z', 'M3 10h18', 'M7 15h3'],
  print: ['M7 9V3h10v6', 'M7 17H4v-7h16v7h-3', 'M7 14h10v7H7z'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  document: ['M6 3h8l5 5v13H6z', 'M14 3v5h5', 'M9 13h7', 'M9 17h7'],
} as const;

export type IconName = keyof typeof iconPaths;
const mirroredIcons = new Set<IconName>(['back', 'chevron']);

/** Line icons on a 24-point grid, as in the Roamenu app. Arrows mirror in right-to-left languages. */
export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={I18nManager.isRTL && mirroredIcons.has(name) ? { transform: [{ scaleX: -1 }] } : undefined}
    >
      {iconPaths[name].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}
