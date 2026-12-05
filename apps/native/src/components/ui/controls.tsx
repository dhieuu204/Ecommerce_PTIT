/** Nút và ô nhập: Button, IconButton, CountBadge, Field, QtyStepper, Tabs, Chip */
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, radius, space } from '@/theme';
import { GradientView } from './gradient';
import { Ionicons, type IconName } from './icons';
import { base } from './styles';
import { T, Text, TextInput } from './text';

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'secondary';

const buttonVariants: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
  outline: { bg: colors.primarySoft, fg: colors.primary, border: colors.primaryBorder },
  secondary: { bg: colors.card, fg: colors.text, border: colors.border },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.danger, fg: colors.onPrimary, border: colors.danger },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  small,
  style,
  flex,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Nút giãn đầy chỗ trống trong hàng */
  flex?: boolean;
}) {
  const v = buttonVariants[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        small && { paddingVertical: 6, paddingHorizontal: 12, minHeight: 34 },
        { backgroundColor: v.bg, borderColor: v.border },
        variant === 'primary' && { borderWidth: 0, overflow: 'hidden' },
        flex && { flex: 1 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        off && { opacity: 0.5 },
        style,
      ]}
    >
      {variant === 'primary' ? <GradientView style={StyleSheet.absoluteFill} /> : null}
      {loading ? (
        <ActivityIndicator size="small" color={v.fg} />
      ) : icon ? (
        <Ionicons name={icon} size={small ? 14 : 18} color={v.fg} />
      ) : null}
      <Text style={{ color: v.fg, fontWeight: '700', fontSize: small ? 13 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  color = colors.text,
  size = 22,
  badge,
  accessibilityLabel,
}: {
  name: IconName;
  onPress?: () => void;
  color?: string;
  size?: number;
  badge?: number;
  /** Nhãn cho trình đọc màn hình (nút chỉ có icon) */
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={{ padding: 4 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Ionicons name={name} size={size} color={color} />
      {badge ? (
        <CountBadge count={badge} style={{ position: 'absolute', top: -2, right: -4 }} />
      ) : null}
    </Pressable>
  );
}

/** Số đếm tròn nhỏ (giỏ hàng, thông báo chưa đọc); 0 thì không hiện */
export function CountBadge({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  if (!count) return null;
  return (
    <View style={[styles.countBadge, style]}>
      <Text style={{ color: colors.onPrimary, fontSize: 10, fontWeight: '700' }}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}

export function Field({
  label,
  error,
  hint,
  style,
  ...input
}: TextInputProps & {
  label?: string;
  error?: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{ gap: 4 }, style]}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        {...input}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
        style={[
          base.input,
          input.multiline && { minHeight: 90, textAlignVertical: 'top' },
          focused && { borderColor: colors.primary, backgroundColor: colors.card },
          !!error && { borderColor: colors.danger },
          input.editable === false && { backgroundColor: colors.neutralSoft, color: colors.muted },
        ]}
      />
      {error ? (
        <T variant="caption" color={colors.danger}>
          {error}
        </T>
      ) : hint ? (
        <T variant="caption">{hint}</T>
      ) : null}
    </View>
  );
}

/** Chọn số lượng: - [n] + */
export function QtyStepper({
  value,
  min = 1,
  max = 999,
  onChange,
  disabled,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const btn = (icon: 'remove' | 'add', off: boolean, next: number) => (
    <Pressable
      disabled={disabled || off}
      onPress={() => onChange(next)}
      hitSlop={4}
      style={({ pressed }) => [styles.stepBtn, pressed && { backgroundColor: colors.border }]}
    >
      <Ionicons name={icon} size={15} color={off || disabled ? colors.faint : colors.heading} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {btn('remove', value <= min, value - 1)}
      <Text style={{ minWidth: 30, textAlign: 'center', fontWeight: '700', color: colors.heading }}>
        {value}
      </Text>
      {btn('add', value >= max, value + 1)}
    </View>
  );
}

/** Thanh tab cuộn ngang (lọc trạng thái đơn, loại báo cáo...) */
export function Tabs<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: Array<{ value: V; label: string; count?: number }>;
  onChange: (v: V) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{
        flexGrow: 0,
        backgroundColor: colors.card,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
      contentContainerStyle={{ paddingHorizontal: space.sm }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: 10,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                color: active ? colors.primary : colors.muted,
                fontWeight: active ? '700' : '500',
              }}
            >
              {o.label}
              {o.count ? ` (${o.count})` : ''}
            </Text>
            <View
              style={{
                marginTop: 6,
                height: 3,
                width: 24,
                borderRadius: radius.round,
                backgroundColor: active ? colors.primary : 'transparent',
              }}
            />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Nút chọn nhỏ (biến thể, bộ lọc) */
export function Chip({
  label,
  active,
  onPress,
  disabled,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.chip,
        active && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text
        style={{
          color: active ? colors.primary : colors.text,
          fontSize: 13,
          fontWeight: active ? '600' : '400',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  countBadge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: radius.round,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.card,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    padding: 3,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.sm - 2,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: colors.card,
  },
});
