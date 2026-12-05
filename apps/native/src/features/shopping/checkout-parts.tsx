/**
 * Các khối giao diện của màn Đặt hàng (app/checkout.tsx): các bước, thẻ địa chỉ, khối shop (dòng hàng, voucher
 * shop, lời nhắn, phí ship), thẻ voucher sàn/mã vận chuyển, ô phương thức thanh toán. Trạng thái và luồng đặt
 * hàng nằm ở màn hình; ở đây chỉ hiển thị. Giống apps/web/src/pages/checkout/checkout.tsx.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Field, Ionicons, QtyStepper, T, type IconName } from '@/components/ui';
import { LinkRow, ShopHeader, Thumb, VariantChip } from '@/features/shopping/checkout-ui';
import { ChangeVariantSheet } from '@/features/shopping/variant-picker';
import type { FreeShipView } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { SHIPPING_SOURCE } from '@/lib/order-labels';
import type {
  AppliedVoucher,
  CheckoutLine,
  CheckoutPreview,
  CheckoutShop,
} from '@/lib/order-types';
import { cardStyle, colors, radius, space } from '@/theme';
import { FlashLineTag } from './flash';

/** Chờ khách bấm xong +/− rồi mới lưu, tránh tính lại phí GHN sau mỗi lần bấm */
export const QUANTITY_SAVE_DELAY = 400;

/** Lời nhắn cho shop tối đa bao nhiêu ký tự (khớp ShopNoteDto của marketplace-service) */
const NOTE_MAX_LENGTH = 200;

/** Sửa dòng hàng ngay trên trang đặt hàng */
export interface LineEdit {
  /** Đang lưu một thay đổi khác: tạm khóa đổi phân loại */
  locked: boolean;
  /** Dòng đang đổi phân loại */
  switching: string | null;
  trackSaving: (delta: 1 | -1) => void;
  saveQuantity: (line: CheckoutLine, quantity: number) => Promise<void>;
  changeVariant: (line: CheckoutLine, variantId: string) => void;
}

/** "Miễn phí vận chuyển đơn từ 300.000đ, tối đa 30.000đ" (SHP-10) */
function freeShipText(f: FreeShipView): string {
  const from = f.minOrder > 0 ? ` đơn từ ${formatMoney(f.minOrder)}` : '';
  return `Miễn phí vận chuyển${from}${f.max === null ? '' : `, tối đa ${formatMoney(f.max)}`}`;
}

/** Thẻ địa chỉ nhận hàng, bấm để đổi */
export function AddressCard({
  address,
  onPress,
}: {
  address: CheckoutPreview['address'];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        cardStyle,
        { flexDirection: 'row', gap: 12, alignItems: 'center' },
        pressed && { opacity: 0.9 },
      ]}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: radius.round,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="location" size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <T variant="caption" style={{ fontWeight: '600', letterSpacing: 0.3 }}>
          ĐỊA CHỈ NHẬN HÀNG
        </T>
        <T bold style={{ color: colors.heading }}>
          {address.receiverName}
          <T muted style={{ fontWeight: '400' }}>
            {'  '}
            {address.phone}
          </T>
        </T>
        <T variant="caption" numberOfLines={2} style={{ color: colors.text }}>
          {address.fullAddress}
        </T>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

/** Thẻ voucher cấp sàn (voucher sàn hoặc mã miễn phí vận chuyển): mã đang áp và lỗi mã gõ tay */
export function VoucherCard({
  icon,
  title,
  applied,
  eligible,
  errors,
  tint,
  onPress,
}: {
  icon: IconName;
  title: string;
  applied: AppliedVoucher | null;
  eligible: number;
  errors: { code: string; message: string }[];
  /** Màu số tiền giảm khi đã áp mã */
  tint: string;
  onPress: () => void;
}) {
  return (
    <View style={[cardStyle, { paddingVertical: 4 }]}>
      <LinkRow
        icon={icon}
        title={title}
        value={
          applied
            ? `-${formatMoney(applied.discount)}`
            : eligible > 0
              ? `${eligible} mã dùng được`
              : 'Nhập mã'
        }
        valueColor={applied ? tint : colors.primary}
        onPress={onPress}
      />
      {applied ? (
        <View style={{ paddingLeft: 40, paddingBottom: 10, marginTop: -4 }}>
          <T variant="caption">
            <T variant="caption" bold color={colors.heading}>
              {applied.code}
            </T>
            {'  '}
            {applied.name}
          </T>
        </View>
      ) : null}
      {errors.map((v) => (
        <T
          key={v.code}
          variant="caption"
          color={colors.danger}
          style={{ paddingLeft: 40, paddingBottom: 8 }}
        >
          Mã {v.code}: {v.message}
        </T>
      ))}
    </View>
  );
}

export function MethodOption({
  selected,
  disabled,
  icon,
  title,
  text,
  onSelect,
}: {
  selected: boolean;
  disabled?: boolean;
  icon: 'card-outline' | 'cash-outline';
  title: string;
  text: string;
  onSelect: () => void;
}) {
  return (
    <Pressable
      disabled={disabled || selected}
      onPress={onSelect}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.card,
        borderRadius: radius.card,
        padding: 12,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: radius.md,
          backgroundColor: selected ? colors.primary : colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={22} color={selected ? colors.onPrimary : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold style={{ color: colors.heading }}>
          {title}
        </T>
        <T variant="caption">{text}</T>
      </View>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: radius.round,
          borderWidth: selected ? 6 : 1.5,
          borderColor: selected ? colors.primary : colors.borderStrong,
          backgroundColor: colors.card,
        }}
      />
    </Pressable>
  );
}

export function ShopBlock({
  shop,
  error,
  onVoucher,
  edit,
  note,
  onNote,
}: {
  shop: CheckoutShop;
  error?: string;
  onVoucher: () => void;
  edit: LineEdit;
  note: string;
  onNote: (note: string) => void;
}) {
  const eligible = shop.vouchers.filter((v) => v.eligible).length;
  const count = shop.items.reduce((a, i) => a + i.quantity, 0);
  const shipDiscount = shop.shippingDiscount + shop.shopShippingDiscount;
  return (
    <View style={[cardStyle, { padding: 0, overflow: 'hidden' }]}>
      <ShopHeader shop={shop.shop} />
      <View style={{ paddingHorizontal: space.md, gap: 12, paddingBottom: 4 }}>
        {shop.items.map((it) => (
          <LineRow key={it.cartItemId} item={it} edit={edit} />
        ))}
      </View>
      <View
        style={{
          marginTop: space.sm,
          paddingHorizontal: space.md,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <LinkRow
          icon="pricetag-outline"
          title="Voucher của shop"
          value={
            shop.shopVoucher
              ? `-${formatMoney(shop.shopVoucher.discount)}`
              : shop.vouchers.length === 0
                ? 'Chưa có'
                : eligible > 0
                  ? `${eligible} mã dùng được`
                  : 'Xem mã'
          }
          valueColor={
            shop.shopVoucher
              ? colors.success
              : shop.vouchers.length === 0
                ? colors.faint
                : colors.primary
          }
          disabled={shop.vouchers.length === 0 && !shop.shopVoucher}
          onPress={onVoucher}
        />
        {error ? (
          <T
            variant="caption"
            color={colors.danger}
            style={{ paddingLeft: 40, marginTop: -4, paddingBottom: 6 }}
          >
            {error}
          </T>
        ) : null}
        {/* Lời nhắn cho shop (ORD-07), gửi kèm lúc đặt hàng */}
        <Field
          value={note}
          onChangeText={onNote}
          maxLength={NOTE_MAX_LENGTH}
          placeholder="Lời nhắn cho shop, ví dụ giờ nhận hàng"
          style={{ paddingVertical: 6 }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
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
            <Ionicons name="car-outline" size={16} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <T>Vận chuyển GHN</T>
            <T variant="caption">{SHIPPING_SOURCE[shop.shippingFeeSource]}</T>
          </View>
          {/* Được giảm phí ship (mã sàn hoặc shop miễn): gạch phí gốc, hiện phí sau giảm */}
          <View style={{ alignItems: 'flex-end' }}>
            {shipDiscount > 0 ? (
              <T
                variant="caption"
                style={{ textDecorationLine: 'line-through', color: colors.faint }}
              >
                {formatMoney(shop.shippingFee)}
              </T>
            ) : null}
            <T style={{ fontWeight: '600' }}>{formatMoney(shop.shippingFee - shipDiscount)}</T>
          </View>
        </View>
        {shop.freeShip && shop.shopShippingDiscount === 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 10 }}>
            <Ionicons name="car-sport-outline" size={14} color={colors.success} />
            <T variant="caption" color={colors.success} style={{ flex: 1 }}>
              {freeShipText(shop.freeShip)}
            </T>
          </View>
        ) : null}
        {shop.platformDiscount > 0 ? (
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10 }}
          >
            <T variant="caption">Phần voucher sàn tính cho shop này</T>
            <T variant="caption" color={colors.primary} style={{ fontWeight: '600' }}>
              -{formatMoney(shop.platformDiscount)}
            </T>
          </View>
        ) : null}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: colors.subtle,
          paddingHorizontal: space.md,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <T muted>Thành tiền ({count} sản phẩm)</T>
        <T style={{ fontWeight: '800', fontSize: 15 }} color={colors.primary}>
          {formatMoney(shop.total)}
        </T>
      </View>
    </View>
  );
}

/** Một dòng hàng: đổi được số lượng và phân loại ngay tại đây (lưu vào đúng dòng giỏ rồi tính lại đơn) */
function LineRow({ item, edit }: { item: CheckoutLine; edit: LineEdit }) {
  const { trackSaving } = edit;
  const unavailable =
    item.state === 'UNAVAILABLE' ||
    item.state === 'OWN_PRODUCT' ||
    item.state === 'SHOP_ON_VACATION';
  const [changing, setChanging] = useState(false);
  // Số lượng hiện ngay khi bấm, lưu sau khi khách dừng bấm
  const [qty, setQty] = useState(item.quantity);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsaved = useRef(0);
  useEffect(() => {
    if (unsaved.current === 0) setQty(item.quantity);
  }, [item.quantity]);
  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        trackSaving(-1);
      }
    },
    [trackSaving],
  );
  const changeQty = (next: number) => {
    const confirmed = item.quantity;
    setQty(next);
    if (timer.current !== null) clearTimeout(timer.current);
    else {
      unsaved.current += 1;
      trackSaving(1);
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      edit
        .saveQuantity(item, next)
        .catch(() => setQty(confirmed))
        .finally(() => {
          unsaved.current -= 1;
          trackSaving(-1);
        });
    }, QUANTITY_SAVE_DELAY);
  };

  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Thumb uri={item.image} size={72} dim={unavailable} />
      <View style={{ flex: 1, gap: 5 }}>
        <T
          numberOfLines={2}
          style={{ fontSize: 13.5, lineHeight: 19, fontWeight: '600', color: colors.heading }}
        >
          {item.productName}
        </T>
        {item.variantName ? (
          <VariantChip
            label={edit.switching === item.cartItemId ? 'Đang đổi…' : item.variantName}
            disabled={unavailable || edit.locked}
            onPress={() => setChanging(true)}
          />
        ) : null}
        <FlashLineTag flash={item.flash} />
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View>
            <T style={{ fontSize: 14.5, fontWeight: '800' }} color={colors.primary}>
              {formatMoney(item.price)}
            </T>
            {item.originalPrice && item.originalPrice > item.price ? (
              <T
                variant="caption"
                style={{ fontSize: 11, textDecorationLine: 'line-through', color: colors.faint }}
              >
                {formatMoney(item.originalPrice)}
              </T>
            ) : null}
          </View>
          {unavailable ? (
            <T variant="caption">x{item.quantity}</T>
          ) : (
            <QtyStepper value={qty} max={Math.max(item.available, 1)} onChange={changeQty} />
          )}
        </View>
        {item.state === 'NOT_ENOUGH_STOCK' ? (
          <T variant="caption" color={colors.warning}>
            Chỉ còn {item.available} sản phẩm
          </T>
        ) : item.state === 'OUT_OF_STOCK' ? (
          <Badge label="Tạm hết hàng" tone="danger" />
        ) : item.state === 'UNAVAILABLE' ? (
          <Badge label="Không còn bán" tone="danger" />
        ) : item.state === 'OWN_PRODUCT' ? (
          <Badge label="Sản phẩm của shop bạn" tone="warning" />
        ) : item.state === 'SHOP_ON_VACATION' ? (
          <Badge label="Shop đang tạm nghỉ" tone="warning" />
        ) : null}
      </View>
      {changing ? (
        <ChangeVariantSheet
          visible
          productId={item.productId}
          variantId={item.variantId}
          onClose={() => setChanging(false)}
          onPick={(variantId) => {
            setChanging(false);
            edit.changeVariant(item, variantId);
          }}
        />
      ) : null}
    </View>
  );
}

/** Ba bước mua hàng, đang ở bước 2 */
export function Steps() {
  const steps = ['Giỏ hàng', 'Đặt hàng', 'Thanh toán'];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm }}>
      {steps.map((label, i) => {
        const done = i < 1;
        const current = i === 1;
        return (
          <View
            key={label}
            style={{
              flex: i < steps.length - 1 ? 1 : 0,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View style={{ alignItems: 'center', gap: 4 }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: radius.round,
                  backgroundColor: done || current ? colors.primary : colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {done ? (
                  <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
                ) : (
                  <T
                    bold
                    color={current ? colors.onPrimary : colors.muted}
                    style={{ fontSize: 12 }}
                  >
                    {i + 1}
                  </T>
                )}
              </View>
              <T
                variant="caption"
                color={current ? colors.primary : undefined}
                style={{ fontWeight: current ? '700' : '500', fontSize: 11 }}
              >
                {label}
              </T>
            </View>
            {i < steps.length - 1 ? (
              <View
                style={{
                  flex: 1,
                  height: 2,
                  marginHorizontal: 6,
                  marginBottom: 18,
                  backgroundColor: done ? colors.primary : colors.border,
                }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
