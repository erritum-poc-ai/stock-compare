import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, minTouch, space } from './theme';

const webFocusStyle =
  Platform.OS === 'web'
    ? ({
        outlineWidth: 2,
        outlineColor: colors.focusRing,
        outlineStyle: 'solid',
        outlineOffset: 2,
      } as const)
    : undefined;

interface ButtonProps {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}

export function Button({
  label,
  onPress,
  accessibilityLabel,
  variant = 'secondary',
  disabled,
}: ButtonProps) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        disabled && styles.disabled,
        state.pressed && styles.pressed,
        'focused' in state && state.focused ? webFocusStyle : undefined,
      ]}
    >
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}

/** A toggle in a group; announces its selected state. */
export function Chip({ label, selected, onPress, accessibilityLabel, disabled }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected, selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.chip,
        selected && styles.chipSelected,
        disabled && styles.disabled,
        state.pressed && styles.pressed,
        'focused' in state && state.focused ? webFocusStyle : undefined,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.sectionTitle}>
      {children}
    </Text>
  );
}

export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'error';
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.notice, tone === 'error' && styles.noticeError]}
    >
      {typeof children === 'string' ? <Text style={styles.noticeText}>{children}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: minTouch,
    minWidth: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  secondary: { backgroundColor: colors.surface, borderColor: colors.controlBorder },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  primaryText: { color: colors.accentText },
  chip: {
    minHeight: minTouch,
    minWidth: minTouch,
    paddingHorizontal: space.md,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  notice: {
    padding: space.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBg,
    gap: space.xs,
  },
  noticeError: { borderColor: colors.danger },
  noticeText: { color: colors.text, fontSize: 15 },
});
