/**
 * Bộ component giao diện dùng chung cho cả 3 khu (mua hàng, Kênh người bán, quản trị).
 * Màn hình nào cũng nên dựng từ các khối này để app trông thống nhất.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageProps } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  ToastAndroid,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { mediaUrl } from '@/lib/config';
import { formatMoney, initials } from '@/lib/format';
import { errorMessage } from '@/lib/query';
import { colors, fontFamilyFor, headerGradient, radius, shadow, shadowStrong, space } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };

// ---------- Thông báo nhanh ----------

/** Thông báo ngắn (toast trên Android, hộp thoại trên iOS) */
export function notify(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert('', message);
}

/** Báo lỗi API/ngoại lệ cho người dùng */
export function notifyError(e: unknown) {
  notify(errorMessage(e));
}

/** Một yêu cầu xác nhận đang chờ, do ConfirmHost hiển thị */
interface ConfirmRequest {
  title: string;
  message: string;
  okText: string;
  destructive: boolean;
  icon?: IconName;
  resolve: (ok: boolean) => void;
}
let showConfirm: ((req: ConfirmRequest) => void) | null = null;

/**
 * Hỏi xác nhận bằng hộp thoại theo giao diện của app; trả true khi người dùng bấm nút đồng ý.
 * Cần <ConfirmHost /> ở app/_layout.tsx (chưa gắn thì dùng hộp thoại hệ thống).
 */
export function confirm(
  title: string,
  message = '',
  okText = 'Đồng ý',
  destructive = false,
  icon?: IconName,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (showConfirm) {
      showConfirm({ title, message, okText, destructive, icon, resolve });
      return;
    }
    Alert.alert(title, message, [
      { text: 'Hủy', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

/** Nơi hiện hộp xác nhận của confirm(): gắn một lần ở gốc app */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    showConfirm = (r) =>
      setReq((cur) => {
        cur?.resolve(false);
        return r;
      });
    return () => {
      showConfirm = null;
    };
  }, []);
  const close = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  const tone = req?.destructive
    ? { fg: colors.danger, bg: colors.dangerSoft }
    : { fg: colors.primary, bg: colors.primarySoft };
  const icon: IconName = req?.icon ?? (req?.destructive ? 'trash-outline' : 'help-circle-outline');
  return (
    <Modal visible={!!req} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(false)}>
      <View style={styles.dialogWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(false)} />
        {req ? (
          <View style={styles.dialog}>
            <View style={[styles.dialogIcon, { backgroundColor: tone.bg }]}>
              <Ionicons name={icon} size={28} color={tone.fg} />
            </View>
            <T variant="subtitle" center style={{ fontSize: 17 }}>
              {req.title}
            </T>
            {req.message ? (
              <T muted center style={{ lineHeight: 21 }}>
                {req.message}
              </T>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm, alignSelf: 'stretch' }}>
              <Button title="Hủy" variant="secondary" flex onPress={() => close(false)} />
              <Button
                title={req.okText}
                variant={req.destructive ? 'danger' : 'primary'}
                flex
                onPress={() => close(true)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

// ---------- Chữ ----------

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
  title: { fontSize: 20, lineHeight: 27, fontWeight: '800', color: colors.heading, letterSpacing: -0.3 },
  subtitle: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.heading, letterSpacing: -0.1 },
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
      <Text style={{ color: colors.primary, fontWeight: '800', fontSize: size, letterSpacing: -0.2 }}>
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

// ---------- Khung màn hình ----------

/**
 * Khung một màn hình: nền xám, cuộn được, kéo để tải lại (khi có onRefresh).
 * scroll=false khi bên trong đã có FlatList.
 */
export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  padded = true,
  edges = [],
  footer,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  padded?: boolean;
  /** Vùng an toàn cần chừa (màn hình không có thanh tiêu đề thì thêm 'top') */
  edges?: Array<'top' | 'bottom'>;
  /** Thanh cố định ở dưới (ví dụ nút Mua ngay, Đặt hàng) */
  footer?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const pad = padded ? { padding: space.md, gap: space.md } : null;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[pad, { paddingBottom: space.xl }, style]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[colors.primary]}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, style]}>{children}</View>
      )}
      {footer ? (
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          {footer}
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Nhóm có tiêu đề (và nút phụ bên phải, ví dụ "Xem tất cả") */
export function Section({
  title,
  right,
  children,
  style,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.card, { gap: space.md }, style]}>
      {title || right ? (
        <View style={styles.rowBetween}>
          {title ? <SectionTitle title={title} /> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Tiêu đề khu có gạch cam phía trước (giống web) */
export function SectionTitle({ title }: { title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
      <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: colors.primary }} />
      <T variant="subtitle" numberOfLines={1} style={{ flexShrink: 1 }}>
        {title}
      </T>
    </View>
  );
}

export function Row({
  children,
  gap = space.sm,
  between,
  wrap,
  style,
}: {
  children: ReactNode;
  gap?: number;
  between?: boolean;
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap },
        between && { justifyContent: 'space-between' },
        wrap && { flexWrap: 'wrap' },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export const Divider = ({ style }: { style?: StyleProp<ViewStyle> }) => (
  <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />
);

/** Một dòng trong danh sách (menu tài khoản, mục cài đặt...) */
export function ListRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  chevron = !!onPress,
  danger,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: '#F9FAFB' }]}
    >
      {icon ? (
        <View
          style={[
            styles.iconBubble,
            { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft },
          ]}
        >
          <Ionicons name={icon} size={18} color={danger ? colors.danger : colors.primary} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <T color={danger ? colors.danger : undefined}>{title}</T>
        {subtitle ? <T variant="caption">{subtitle}</T> : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
    </Pressable>
  );
}

/** Một nhóm dòng menu trong thẻ trắng (tab "Tôi", trang đầu Kênh người bán, quản trị) */
export function MenuGroup({
  items,
}: {
  items: Array<{
    icon: IconName;
    title: string;
    subtitle?: string;
    onPress: () => void;
    badge?: number;
    danger?: boolean;
  }>;
}) {
  return (
    <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
      {items.map((it, i) => (
        <View key={it.title}>
          {i > 0 ? <Divider style={{ marginLeft: 62 }} /> : null}
          <ListRow
            icon={it.icon}
            title={it.title}
            subtitle={it.subtitle}
            danger={it.danger}
            onPress={it.onPress}
            right={it.badge ? <CountBadge count={it.badge} /> : undefined}
          />
        </View>
      ))}
    </View>
  );
}

/** Cặp nhãn - giá trị (chi tiết đơn, thông tin shop...) */
export function InfoRow({ label, value, bold }: { label: string; value: ReactNode; bold?: boolean }) {
  return (
    <View style={styles.rowBetween}>
      <T muted style={{ flexShrink: 0, marginRight: space.md }}>
        {label}
      </T>
      {typeof value === 'string' || typeof value === 'number' ? (
        <T bold={bold} style={{ flex: 1, textAlign: 'right' }}>
          {value}
        </T>
      ) : (
        value
      )}
    </View>
  );
}

// ---------- Nút và ô nhập ----------

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'secondary';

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

const buttonVariants: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
  outline: { bg: colors.primarySoft, fg: colors.primary, border: colors.primaryBorder },
  secondary: { bg: '#fff', fg: colors.text, border: colors.border },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.danger, fg: '#fff', border: colors.danger },
};

export function IconButton({
  name,
  onPress,
  color = colors.text,
  size = 22,
  badge,
}: {
  name: IconName;
  onPress?: () => void;
  color?: string;
  size?: number;
  badge?: number;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ padding: 4 }}>
      <Ionicons name={name} size={size} color={color} />
      {badge ? <CountBadge count={badge} style={{ position: 'absolute', top: -2, right: -4 }} /> : null}
    </Pressable>
  );
}

export function CountBadge({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  if (!count) return null;
  return (
    <View style={[styles.countBadge, style]}>
      <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>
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
}: TextInputProps & { label?: string; error?: string; hint?: string; style?: StyleProp<ViewStyle> }) {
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
          styles.input,
          input.multiline && { minHeight: 90, textAlignVertical: 'top' },
          focused && { borderColor: colors.primary, backgroundColor: '#fff' },
          !!error && { borderColor: colors.danger },
          input.editable === false && { backgroundColor: '#F3F4F6', color: colors.muted },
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

/** Ô chọn một giá trị trong danh sách (mở bảng chọn), dùng cho tỉnh/huyện, danh mục, lý do... */
export function SelectField<V extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Chọn',
  error,
  disabled,
  searchable,
}: {
  label?: string;
  value: V | null | undefined;
  options: Array<{ value: V; label: string; description?: string }>;
  onChange: (value: V) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value);
  const shown = q
    ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
    : options;
  return (
    <View style={{ gap: 4 }}>
      {label ? <T variant="label">{label}</T> : null}
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.input,
          styles.rowBetween,
          !!error && { borderColor: colors.danger },
          disabled && { backgroundColor: '#F3F4F6' },
        ]}
      >
        <T color={current ? colors.text : colors.faint} numberOfLines={1} style={{ flex: 1 }}>
          {current?.label ?? placeholder}
        </T>
        <Ionicons name="chevron-down" size={16} color={colors.muted} />
      </Pressable>
      {error ? (
        <T variant="caption" color={colors.danger}>
          {error}
        </T>
      ) : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title={label ?? placeholder}>
        {searchable ? (
          <Field placeholder="Tìm..." value={q} onChangeText={setQ} style={{ marginBottom: 8 }} />
        ) : null}
        <FlatList
          data={shown}
          keyExtractor={(o) => String(o.value)}
          style={{ maxHeight: 420 }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={Divider}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onChange(item.value);
                setOpen(false);
                setQ('');
              }}
              style={[styles.rowBetween, { paddingVertical: 12 }]}
            >
              <View style={{ flex: 1 }}>
                <T bold={item.value === value}>{item.label}</T>
                {item.description ? <T variant="caption">{item.description}</T> : null}
              </View>
              {item.value === value ? (
                <Ionicons name="checkmark" size={18} color={colors.primary} />
              ) : null}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

/** Bảng trượt từ dưới lên (chọn biến thể, lọc, nhập lý do...) */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <View style={[styles.rowBetween, { marginBottom: space.sm }]}>
          <T variant="subtitle">{title ?? ''}</T>
          <IconButton name="close" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingTop: space.md }}>{footer}</View> : null}
      </SafeAreaView>
    </Modal>
  );
}

/** Hộp nhập một đoạn chữ (lý do từ chối, ghi chú...). Trả chuỗi hoặc null khi hủy. */
export function PromptSheet({
  visible,
  title,
  label,
  placeholder,
  okText = 'Xác nhận',
  required = true,
  onSubmit,
  onClose,
  loading,
}: {
  visible: boolean;
  title: string;
  label?: string;
  placeholder?: string;
  okText?: string;
  required?: boolean;
  onSubmit: (text: string) => void;
  onClose: () => void;
  loading?: boolean;
}) {
  const [text, setText] = useState('');
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={okText}
          loading={loading}
          disabled={required && !text.trim()}
          onPress={() => onSubmit(text.trim())}
        />
      }
    >
      <Field label={label} placeholder={placeholder} value={text} onChangeText={setText} multiline />
    </Sheet>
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
      <Text style={{ minWidth: 30, textAlign: 'center', fontWeight: '700', color: colors.heading }}>{value}</Text>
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
      style={{ flexGrow: 0, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border }}
      contentContainerStyle={{ paddingHorizontal: space.sm }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10, alignItems: 'center' }}
          >
            <Text style={{ color: active ? colors.primary : colors.muted, fontWeight: active ? '700' : '500' }}>
              {o.label}
              {o.count ? ` (${o.count})` : ''}
            </Text>
            <View
              style={{
                marginTop: 6,
                height: 3,
                width: 24,
                borderRadius: 2,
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
      <Text style={{ color: active ? colors.primary : colors.text, fontSize: 13, fontWeight: active ? '600' : '400' }}>{label}</Text>
    </Pressable>
  );
}

// ---------- Trạng thái ----------

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
const tones: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: '#F3F4F6', fg: colors.muted },
  primary: { bg: colors.primarySoft, fg: colors.primary },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.info },
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = tones[tone];
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text style={{ color: t.fg, fontSize: 11.5, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Loading({ full = true }: { full?: boolean }) {
  return (
    <View style={[{ padding: space.xl, alignItems: 'center' }, full && { flex: 1, justifyContent: 'center' }]}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="cloud-offline-outline" size={36} color={colors.danger} />
      </View>
      <T muted center>
        {errorMessage(error)}
      </T>
      {onRetry ? <Button title="Thử lại" variant="outline" small onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.center}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={38} color={colors.primary} />
      </View>
      <T variant="subtitle" center>
        {title}
      </T>
      {description ? (
        <T muted center>
          {description}
        </T>
      ) : null}
      {action}
    </View>
  );
}

/**
 * Hiển thị theo trạng thái của một truy vấn React Query: đang tải, lỗi (có nút thử lại), hoặc nội dung.
 * Dùng: <QueryView query={q}>{(data) => ...}</QueryView>
 */
export function QueryView<D>({
  query,
  children,
}: {
  query: { data: D | undefined; error: unknown; isPending: boolean; refetch: () => unknown };
  children: (data: D) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.error || query.data === undefined)
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

// ---------- Ảnh ----------

/** Ảnh từ máy chủ (tự đổi localhost theo địa chỉ máy chủ, xem lib/config.ts) */
export function Img({
  uri,
  size,
  style,
  rounded,
  ...rest
}: Omit<ImageProps, 'source'> & { uri: string | null | undefined; size?: number; rounded?: boolean }) {
  const url = mediaUrl(uri);
  const box: ViewStyle = size ? { width: size, height: size } : {};
  if (!url) {
    return (
      <View style={[box, styles.imgPlaceholder, rounded && { borderRadius: radius.round }, style as ViewStyle]}>
        <Ionicons name="image-outline" size={size ? Math.min(28, size / 2) : 24} color={colors.faint} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: url }}
      contentFit="cover"
      transition={150}
      style={[box as object, { backgroundColor: "#F3F4F6" }, rounded && { borderRadius: radius.round }, style]}
      {...rest}
    />
  );
}

/** Ảnh đại diện: ảnh nếu có, không thì chữ cái đầu của tên */
export function Avatar({ name, uri, size = 40 }: { name: string; uri?: string | null; size?: number }) {
  if (uri) return <Img uri={uri} size={size} rounded />;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: size * 0.38 }}>
        {initials(name) || '?'}
      </Text>
    </View>
  );
}

/** Ô số liệu (báo cáo, ví, tổng quan) */
export function StatTile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: Tone }) {
  return (
    <View style={[styles.card, { flex: 1, minWidth: 140, gap: 4, borderLeftWidth: 3, borderLeftColor: tone ? tones[tone].fg : colors.primary }]}>
      <T variant="caption">{label}</T>
      <T variant="subtitle" color={tone ? tones[tone].fg : undefined}>
        {value}
      </T>
      {hint ? <T variant="caption">{hint}</T> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
    ...shadow,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm },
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
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.input,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 12,
    paddingHorizontal: space.lg,
    backgroundColor: colors.card,
  },
  iconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  footer: {
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    ...shadowStrong,
  },
  countBadge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  dialogWrap: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.lg,
    alignItems: 'center',
    gap: space.sm,
    boxShadow: '0px 12px 40px rgba(15, 23, 42, 0.25)',
  },
  dialogIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    paddingTop: space.sm,
    maxHeight: '88%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    marginBottom: space.sm,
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
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#fff',
  },
  imgPlaceholder: { backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
});

/** Nền gradient cam của phần đầu trang (#F53D2D → #FF6633, theo CLAUDE.md) */
export function GradientView({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <LinearGradient colors={headerGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={style}>
      {children}
    </LinearGradient>
  );
}
