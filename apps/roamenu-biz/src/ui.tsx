import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { BizLogo, BizMark, colors, Icon, type IconName } from './brand';
import { text } from './text';

// Roamenu's design (apps/roamenu/src/styles.ts): white surfaces with hairline dividers rather than boxes,
// serif headlines, teal buttons, gold for small highlights, and a dark floating bar for a page's actions.
// Layout uses start/end, so it works right to left too.

export { colors };
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' });
const gutter = 22;

/** A round button in the top bar, like Roamenu's back and account buttons. */
export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <Icon name={icon} />
    </Pressable>
  );
}

type ScreenProps = {
  /** The page heading, in the serif. */
  title?: string;
  /** A small teal line above the title. */
  eyebrow?: string;
  /** A muted line under the title. */
  meta?: string;
  /** Shows a back button and the app mark; without it, the logo. */
  onBack?: () => void;
  /** Shows the account button on the right. */
  onAccount?: () => void;
  /** Replaces the account button, for example with a page's own menu. */
  action?: ReactNode;
  /** A floating bar of the page's main actions, at the bottom. */
  dock?: ReactNode;
  children: ReactNode;
};

/** A page: Roamenu's top bar, a serif heading, then the content. */
export function Screen({ title, eyebrow, meta, onBack, onAccount, action, dock, children }: ScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        {onBack ? <IconButton icon="back" label={text.back} onPress={onBack} /> : <BizLogo compact />}
        {onBack ? <BizMark size={30} /> : null}
        <View style={styles.topBarEnd}>
          {action ?? (onAccount ? <IconButton icon="user" label={text.account} onPress={onAccount} /> : null)}
        </View>
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, dock ? styles.contentWithDock : null]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {title ? (
            <View style={styles.pageHeader}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow.toLocaleUpperCase()}</Text> : null}
              <Text style={styles.title}>{title}</Text>
              {meta ? <Text style={styles.meta}>{meta}</Text> : null}
            </View>
          ) : null}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
      {dock}
    </SafeAreaView>
  );
}

/** The dark floating bar of a page's main actions, as on Roamenu's menu page. */
export function Dock({ children }: { children: ReactNode }) {
  return <View style={styles.dock}>{children}</View>;
}

export function DockAction({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.dockAction, (pressed || disabled) && styles.pressed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Icon name={icon} color={colors.white} size={22} />
      <Text style={styles.dockLabel} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'link' | 'quietDanger';
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
}) {
  const inactive = disabled || busy;
  const iconColor =
    kind === 'primary'
      ? colors.white
      : kind === 'secondary'
        ? colors.tealDark
        : kind === 'link'
          ? colors.teal
          : colors.danger;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        kind === 'primary' && styles.button,
        kind === 'secondary' && styles.buttonSecondary,
        kind === 'danger' && styles.buttonDanger,
        kind === 'link' && styles.buttonLink,
        kind === 'quietDanger' && styles.buttonQuietDanger,
        (pressed || inactive) && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? colors.white : colors.teal} />
      ) : (
        <>
          {icon ? <Icon name={icon} color={iconColor} /> : null}
          <Text
            style={[
              kind === 'primary' && styles.buttonText,
              kind === 'secondary' && styles.buttonTextSecondary,
              kind === 'danger' && styles.buttonTextDanger,
              kind === 'link' && styles.linkText,
              kind === 'quietDanger' && styles.quietDangerText,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#94A3B8"
        style={[styles.input, input.multiline && styles.inputMultiline]}
        {...input}
      />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** A small uppercase label over a group, as Roamenu's "HOW IT WORKS". */
export function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children.toLocaleUpperCase()}</Text>;
}

/** A tappable row between hairlines, with an icon, a title, a hint and a chevron. */
export function ListRow({
  icon,
  title,
  hint,
  end,
  onPress,
}: {
  icon?: IconName;
  title: string;
  hint?: string;
  end?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && onPress ? styles.rowPressed : null]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} color={colors.teal} />
        </View>
      ) : null}
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle}>{title}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      {end ?? (onPress ? <Icon name="chevron" color={colors.muted} /> : null)}
    </Pressable>
  );
}

/** A bordered panel for a self-contained block, such as a plan or a form. */
export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Message({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' | 'warning' }) {
  if (!children) return null;
  return (
    <Text
      style={[styles.message, kind === 'error' && styles.messageError, kind === 'warning' && styles.messageWarning]}
    >
      {children}
    </Text>
  );
}

export function Loading({ label = text.loading }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.teal} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

const hairline = StyleSheet.hairlineWidth;

export const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.white,
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 0,
  },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },

  // Top bar and page heading
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  topBarEnd: { alignItems: 'flex-end', minWidth: 40 },
  iconButton: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  // Kept for screens that build their own headers.
  header: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: 16 },
  headerLink: { color: colors.teal, fontSize: 15, fontWeight: '600' },
  headerTitle: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '700' },
  headerAction: { minWidth: 24 },
  content: { gap: 16, padding: gutter, paddingBottom: 48, paddingTop: 12 },
  contentWithDock: { paddingBottom: 130 },
  pageHeader: { gap: 6, marginBottom: 4 },
  eyebrow: { color: colors.teal, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  title: { color: colors.ink, fontFamily: serif, fontSize: 32, lineHeight: 38 },
  heroTitle: { color: colors.ink, fontFamily: serif, fontSize: 38, lineHeight: 44 },
  heroAccent: { color: colors.teal, fontStyle: 'italic' },
  meta: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  subtitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  body: { color: colors.inkSoft, fontSize: 15, lineHeight: 22 },

  // Buttons
  button: {
    alignItems: 'center',
    backgroundColor: colors.teal,
    borderRadius: 16,
    elevation: 3,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: 20,
    shadowColor: colors.teal,
    shadowOffset: { height: 6, width: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
  },
  buttonText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  buttonSecondary: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 20,
  },
  buttonTextSecondary: { color: colors.tealDark, fontSize: 16, fontWeight: '600' },
  buttonDanger: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 50,
  },
  buttonTextDanger: { color: colors.danger, fontSize: 16, fontWeight: '600' },
  buttonLink: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 36 },
  linkText: { color: colors.teal, fontSize: 15, fontWeight: '600' },
  buttonQuietDanger: { alignItems: 'center', paddingVertical: 10 },
  quietDangerText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  buttons: { gap: 10 },
  // Kept for screens that still refer to them.
  buttonLinkText: { color: colors.teal },
  buttonDimmed: { opacity: 0.6 },

  // Fields and chips
  field: { gap: 6 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    minHeight: 52,
    paddingHorizontal: 14,
    textAlign: 'auto',
  },
  inputMultiline: { minHeight: 88, paddingVertical: 12, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderColor: colors.line, borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7 },
  chipSelected: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { color: colors.inkSoft, fontSize: 14 },
  chipTextSelected: { color: colors.white, fontWeight: '600' },

  // Lists: rows between hairlines, under small uppercase labels
  sectionLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.8, marginTop: 10 },
  sectionHeading: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.8, marginTop: 14 },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: hairline,
    flexDirection: 'row',
    gap: 14,
    minHeight: 56,
    paddingVertical: 14,
  },
  rowPressed: { backgroundColor: colors.tealMist },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: colors.tealMist,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  rowMain: { flex: 1, gap: 3 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  rowHint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  rowEnd: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 18,
  },

  // Messages
  message: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  messageError: { color: colors.danger },
  messageWarning: {
    backgroundColor: colors.creamSoft,
    borderRadius: 10,
    color: '#6B5414',
    fontSize: 13,
    lineHeight: 19,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  loading: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 32 },

  // The floating action bar
  dock: {
    alignItems: 'center',
    backgroundColor: colors.ink,
    borderRadius: 22,
    bottom: 24,
    elevation: 8,
    flexDirection: 'row',
    justifyContent: 'space-around',
    left: 16,
    minHeight: 62,
    paddingHorizontal: 6,
    position: 'absolute',
    right: 16,
    shadowColor: colors.ink,
    shadowOffset: { height: 10, width: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 18,
  },
  dockAction: { alignItems: 'center', flex: 1, gap: 4, paddingHorizontal: 2, paddingVertical: 10 },
  dockLabel: { color: colors.white, fontSize: 12, fontWeight: '600' },
});
