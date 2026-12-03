import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { text } from './text';

// Small building blocks shared by the screens. Layout uses start/end, so it works right to left too.

export const colors = {
  ink: '#102A2E',
  muted: '#5C6B6D',
  accent: '#007C83',
  accentDark: '#005E63',
  surface: '#FFFFFF',
  page: '#F7F5F0',
  line: 'rgba(16, 42, 46, 0.12)',
  warm: '#F2B84B',
  danger: '#B3261E',
};

export function Screen({
  title,
  onBack,
  action,
  children,
}: {
  title: string;
  onBack?: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.headerLink}>‹ {text.back}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.headerAction}>{action}</View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'link';
  busy?: boolean;
  disabled?: boolean;
}) {
  const inactive = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.button,
        kind === 'secondary' && styles.buttonSecondary,
        kind === 'danger' && styles.buttonDanger,
        kind === 'link' && styles.buttonLink,
        (pressed || inactive) && styles.buttonDimmed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? '#FFFFFF' : colors.accent} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            kind !== 'primary' && styles.buttonTextSecondary,
            kind === 'danger' && styles.buttonTextDanger,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#8C877D"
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
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.page, flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerLink: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  headerTitle: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '700' },
  headerAction: { minWidth: 24 },
  content: { gap: 16, padding: 16, paddingBottom: 48 },
  title: { color: colors.ink, fontFamily: 'Georgia', fontSize: 30, lineHeight: 36 },
  subtitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  body: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  button: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: 8,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonSecondary: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 1 },
  buttonDanger: { backgroundColor: colors.surface, borderColor: colors.danger, borderWidth: 1 },
  buttonLink: { backgroundColor: 'transparent', minHeight: 36 },
  buttonDimmed: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  buttonTextSecondary: { color: colors.accent },
  buttonTextDanger: { color: colors.danger },
  field: { gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlign: 'auto',
  },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderColor: colors.line, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.ink, fontSize: 14 },
  chipTextSelected: { color: '#FFFFFF', fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  row: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  rowEnd: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'] },
  sectionHeading: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 8,
    textTransform: 'uppercase',
  },
  message: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  messageError: { color: colors.danger },
  messageWarning: { backgroundColor: 'rgba(242, 184, 75, 0.18)', borderRadius: 6, padding: 10 },
  loading: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 32 },
  buttons: { gap: 10 },
});
