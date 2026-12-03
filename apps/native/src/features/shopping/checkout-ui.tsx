/**
 * Các mảnh giao diện dùng chung cho Giỏ hàng và Đặt hàng: ô chọn, ảnh sản phẩm thu nhỏ, nhãn phân loại,
 * đầu khối shop, dòng lối vào (voucher), thanh tổng tiền dưới cùng.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Avatar, Button, Img, Ionicons, T, type IconName } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { colors, radius, space } from '@/theme';

/** Ô chọn vuông bo góc: chọn thì nền cam, dấu tích trắng */
export function Checkbox({ on, disabled, onPress }: { on: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10}>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 6,
          borderWidth: on ? 0 : 1.5,
          borderColor: disabled ? colors.border : '#C9CDD4',
          backgroundColor: on ? colors.primary : disabled ? colors.bg : '#fff',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
      </View>
    </Pressable>
  );
}

/** Ảnh sản phẩm trong khung xám nhạt */
export function Thumb({ uri, size, dim, onPress }: { uri: string | null; size: number; dim?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{ width: size, height: size, backgroundColor: '#F6F6F8', borderRadius: radius.md, padding: 6 }}
    >
      <Img uri={uri} style={{ flex: 1, backgroundColor: 'transparent', opacity: dim ? 0.45 : 1 }} contentFit="contain" />
    </Pressable>
  );
}

/** Nhãn phân loại (bấm để đổi) */
export function VariantChip({ label, onPress, disabled }: { label: string; onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable
      disabled={disabled || !onPress}
      onPress={onPress}
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: colors.bg,
        borderRadius: radius.sm - 2,
        paddingHorizontal: 8,
        paddingVertical: 3,
        maxWidth: '100%',
      }}
    >
      <T variant="caption" numberOfLines={1} style={{ flexShrink: 1, color: colors.text }}>
        {label}
      </T>
      {!disabled && onPress ? <Ionicons name="chevron-down" size={12} color={colors.muted} /> : null}
    </Pressable>
  );
}

/** Đầu khối của một shop: (ô chọn) + logo + tên + lối vào trang shop */
export function ShopHeader({
  shop,
  left,
}: {
  shop: { id: string; name: string; logoUrl: string | null };
  left?: ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.md, paddingVertical: 12 }}>
      {left}
      <Pressable
        onPress={() => router.push({ pathname: '/shop/[id]', params: { id: shop.id } })}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Avatar name={shop.name} uri={shop.logoUrl} size={26} />
        <T bold numberOfLines={1} style={{ flexShrink: 1, color: colors.heading }}>
          {shop.name}
        </T>
        <Ionicons name="chevron-forward" size={14} color={colors.faint} />
      </Pressable>
    </View>
  );
}

/** Dòng lối vào có icon (voucher, địa chỉ...): bấm để mở bảng chọn */
export function LinkRow({
  icon,
  title,
  value,
  valueColor = colors.primary,
  onPress,
  disabled,
}: {
  icon: IconName;
  title: string;
  value?: string;
  valueColor?: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: radius.sm,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={16} color={colors.primary} />
      </View>
      <T style={{ flex: 1 }}>{title}</T>
      {value ? (
        <T style={{ fontSize: 13, fontWeight: '600' }} color={valueColor} numberOfLines={1}>
          {value}
        </T>
      ) : null}
      {onPress && !disabled ? <Ionicons name="chevron-forward" size={16} color={colors.faint} /> : null}
    </Pressable>
  );
}

/** Một dòng tiền: nhãn bên trái, số bên phải */
export function MoneyRow({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: 'discount' | 'muted';
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <T muted>{label}</T>
        {note ? <T variant="caption">{note}</T> : null}
      </View>
      <T style={{ fontWeight: '600' }} color={tone === 'discount' ? colors.success : colors.text}>
        {value}
      </T>
    </View>
  );
}

/** Đường kẻ đứt (ngăn cách phần tổng) */
export function DashedLine() {
  return <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.border, marginVertical: 2 }} />;
}

/** Thanh tổng tiền dưới cùng: nhãn, số tiền lớn, tiết kiệm, nút hành động */
export function SummaryBar({
  label = 'Tổng thanh toán',
  total,
  saved,
  busy,
  left,
  button,
}: {
  label?: string;
  total: number;
  saved?: number;
  busy?: boolean;
  left?: ReactNode;
  button: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean };
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {left}
      <View style={{ flex: 1, alignItems: left ? 'flex-end' : 'flex-start' }}>
        <T variant="caption">{label}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          <T style={{ fontSize: 19, fontWeight: '800', letterSpacing: -0.3, opacity: busy ? 0.5 : 1 }} color={colors.primary}>
            {formatMoney(total)}
          </T>
        </View>
        {saved && saved > 0 ? (
          <T variant="caption" color={colors.success} style={{ fontWeight: '600' }}>
            Tiết kiệm {formatMoney(saved)}
          </T>
        ) : null}
      </View>
      <Button
        title={button.title}
        onPress={button.onPress}
        disabled={button.disabled}
        loading={button.loading}
        style={{ minWidth: 132 }}
      />
    </View>
  );
}

/** Hộp cảnh báo (vàng) có tiêu đề, các dòng chi tiết và nút tùy chọn */
export function WarningBox({ title, lines, action }: { title: string; lines?: string[]; action?: ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: colors.warningSoft,
        borderRadius: radius.card,
        padding: space.md,
        gap: 4,
        flexDirection: 'row',
      }}
    >
      <Ionicons name="alert-circle" size={20} color={colors.warning} />
      <View style={{ flex: 1, gap: 4, marginLeft: 8 }}>
        <T bold style={{ color: colors.heading }}>
          {title}
        </T>
        {lines?.map((l, i) => (
          <T key={i} variant="caption">
            • {l}
          </T>
        ))}
        {action}
      </View>
    </View>
  );
}
