/** Khung và bố cục: Screen, Card, Section, Row, Divider, ListRow, MenuGroup, InfoRow, MoneyRow */
import type { ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMoney } from '@/lib/format';
import { colors, radius, shadowStrong, space } from '@/theme';
import { CountBadge } from './controls';
import { Ionicons, type IconName } from './icons';
import { base } from './styles';
import { T } from './text';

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

/** Thẻ trắng bo góc có bóng mềm; có onPress thì bấm được */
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
        style={({ pressed }) => [
          base.card,
          pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[base.card, style]}>{children}</View>;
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
    <View style={[base.card, { gap: space.md }, style]}>
      {title || right ? (
        <View style={base.rowBetween}>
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
      <View
        style={{
          width: 4,
          height: 18,
          borderRadius: radius.round,
          backgroundColor: colors.primary,
        }}
      />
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
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.input }]}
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
    <View style={[base.card, { padding: 0, overflow: 'hidden' }]}>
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
export function InfoRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: ReactNode;
  bold?: boolean;
}) {
  return (
    <View style={base.rowBetween}>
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

/**
 * Một dòng tiền: nhãn (kèm gợi ý nhỏ) bên trái, số tiền bên phải.
 * - `minus`: khoản trừ (phí sàn, voucher tính vào tiền của shop): thêm dấu "-" khi số dương.
 * - `discount`: khoản người mua được giảm (voucher): như `minus` và tô màu xanh.
 * - `strong`: dòng nhấn (tổng, số nhận): nhãn đậm, số đậm màu cam.
 * - `total`: như `strong` nhưng số to hơn (Thành tiền của đơn).
 * `value` là số đồng; truyền chuỗi khi cần hiện chữ thay số (ví dụ "Miễn phí").
 */
export function MoneyRow({
  label,
  value,
  hint,
  minus,
  discount,
  strong,
  total,
}: {
  label: string;
  value: number | string;
  hint?: string;
  minus?: boolean;
  discount?: boolean;
  strong?: boolean;
  total?: boolean;
}) {
  const emphasis = strong || total;
  const text =
    typeof value === 'number'
      ? `${(minus || discount) && value > 0 ? '-' : ''}${formatMoney(value)}`
      : value;
  return (
    <Row between gap={space.md} style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <T muted={!emphasis} bold={emphasis}>
          {label}
        </T>
        {hint ? <T variant="caption">{hint}</T> : null}
      </View>
      <T
        bold={emphasis}
        color={emphasis ? colors.primary : discount ? colors.success : colors.text}
        style={[!emphasis && { fontWeight: '600' }, total && { fontSize: 18, lineHeight: 24 }]}
      >
        {text}
      </T>
    </Row>
  );
}

const styles = StyleSheet.create({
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
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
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
});
