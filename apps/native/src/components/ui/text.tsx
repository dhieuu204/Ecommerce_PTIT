/** Chữ: Text/TextInput kèm font của app, chữ theo kiểu (T), giá tiền (Price) */
import type { ComponentProps, ReactNode } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { formatMoney } from '@/lib/format';
import { colors, fontFamilyFor } from '@/theme';

/** Gắn font Plus Jakarta Sans đúng độ đậm cho một style chữ */
export function withFont<S extends StyleProp<TextStyle>>(style: S): StyleProp<TextStyle> {
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return style;
  return [style, { fontFamily: fontFamilyFor(flat.fontWeight), fontWeight: 'normal' }];
}

/** Text của react-native kèm font của app: màn hình nào cần Text thô thì import từ đây */
export function Text(props: TextProps) {
  return <RNText {...props} style={withFont([{ color: colors.text }, props.style])} />;
}

/** TextInput kèm font của app */
export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={withFont(props.style)} />;
}

type TextVariant = 'title' | 'subtitle' | 'body' | 'caption' | 'label';
const textStyles: Record<TextVariant, TextStyle> = {
  title: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '800',
    color: colors.heading,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: colors.heading,
    letterSpacing: -0.1,
  },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  caption: { fontSize: 12, lineHeight: 17, color: colors.muted },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.text },
};

export function T({
  variant = 'body',
  muted,
  color,
  bold,
  center,
  style,
  numberOfLines,
  onPress,
  children,
}: {
  variant?: TextVariant;
  muted?: boolean;
  color?: string;
  bold?: boolean;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Chữ bấm được (ví dụ mã đơn trong câu trả lời của trợ lý) */
  onPress?: () => void;
  children: ReactNode;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      onPress={onPress}
      style={[
        textStyles[variant],
        muted && { color: colors.muted },
        color ? { color } : null,
        bold && { fontWeight: '700' },
        center && { textAlign: 'center' },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** Giá: giá bán màu chính, giá gốc gạch ngang nếu có */
export function Price({
  value,
  max,
  original,
  size = 16,
}: {
  value: number;
  /** Giá cao nhất (sản phẩm nhiều biến thể): hiện "a - b" */
  max?: number | null;
  original?: number | null;
  size?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
      <Text
        style={{ color: colors.primary, fontWeight: '800', fontSize: size, letterSpacing: -0.2 }}
      >
        {formatMoney(value)}
        {max && max !== value ? ` - ${formatMoney(max)}` : ''}
      </Text>
      {original && original > value ? (
        <Text
          style={{ color: colors.faint, fontSize: size - 4, textDecorationLine: 'line-through' }}
        >
          {formatMoney(original)}
        </Text>
      ) : null}
    </View>
  );
}
