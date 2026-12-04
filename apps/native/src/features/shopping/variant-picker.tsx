/**
 * Chọn phân loại hàng (nhóm 1, nhóm 2) theo quy tắc của lib/variants.ts: dùng ở trang sản phẩm và nút "Đổi"
 * phân loại trong giỏ hàng.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Img, Loading, Price, QtyStepper, Row, Sheet, T } from '@/components/ui';
import { API, api } from '@/lib/api';
import type { ProductDetail } from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import {
  findVariant,
  group1Choices,
  group2Choices,
  initialSelection,
  pickGroup1,
  type Selection,
} from '@/lib/variants';
import { colors, radius, space } from '@/theme';

/** Ô một lựa chọn (tên + giá, hết hàng thì mờ) */
function OptionBox({
  label,
  sub,
  selected,
  disabled,
  image,
  onPress,
}: {
  label: string;
  sub: string;
  selected: boolean;
  disabled: boolean;
  image?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.card,
        borderRadius: radius.md,
        paddingHorizontal: 8,
        paddingVertical: 6,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {image ? <Img uri={image} size={28} /> : null}
      <View>
        <T bold={selected} color={selected ? colors.primary : undefined} style={{ fontSize: 13 }}>
          {label}
        </T>
        <T variant="caption">{sub}</T>
      </View>
    </Pressable>
  );
}

/** Các ô chọn nhóm 1 và nhóm 2 của một sản phẩm */
export function VariantOptions({
  product,
  sel,
  onChange,
}: {
  product: ProductDetail;
  sel: Selection;
  onChange: (next: Selection) => void;
}) {
  const { variants } = product;
  const hasGroup1 = !!product.option1Name && variants.some((v) => v.option1Value);
  const hasGroup2 = !!product.option2Name && variants.some((v) => v.option2Value);
  const optionImage = (value: string | null) =>
    value ? (product.images.find((i) => i.option1Value === value)?.url ?? null) : null;
  return (
    <View style={{ gap: space.md }}>
      {hasGroup1 ? (
        <View style={{ gap: 6 }}>
          <T variant="label">
            {product.option1Name}: <T muted>{sel.o1 ?? ''}</T>
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {group1Choices(variants).map((c) => {
              const same = hasGroup2 ? findVariant(variants, { o1: c.value, o2: sel.o2 }) : null;
              const price = same?.price ?? c.price;
              return (
                <OptionBox
                  key={c.value}
                  label={c.value}
                  sub={c.disabled ? 'Hết hàng' : price !== null ? formatMoney(price) : ''}
                  selected={c.value === sel.o1}
                  disabled={c.disabled}
                  image={optionImage(c.value)}
                  onPress={() => onChange(pickGroup1(variants, sel, c.value))}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {hasGroup2 ? (
        <View style={{ gap: 6 }}>
          <T variant="label">{product.option2Name}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {group2Choices(variants, sel).map((c) => {
              const v = findVariant(variants, { o1: sel.o1, o2: c.value });
              return (
                <OptionBox
                  key={c.value}
                  label={c.value}
                  sub={c.disabled ? 'Hết hàng' : v ? formatMoney(v.price) : ''}
                  selected={c.value === sel.o2}
                  disabled={c.disabled}
                  onPress={() => onChange({ o1: sel.o1, o2: c.value })}
                />
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Bảng chọn phân loại + số lượng của trang sản phẩm (bấm Thêm vào giỏ / Mua ngay).
 * `mode` quyết định nút xác nhận.
 */
export function BuySheet({
  product,
  visible,
  mode,
  sel,
  onSel,
  qty,
  onQty,
  busy,
  onClose,
  onConfirm,
}: {
  product: ProductDetail;
  visible: boolean;
  mode: 'cart' | 'buy';
  sel: Selection;
  onSel: (s: Selection) => void;
  qty: number;
  onQty: (n: number) => void;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const variant = findVariant(product.variants, sel) ?? product.variants[0]!;
  const image =
    (sel.o1 ? product.images.find((i) => i.option1Value === sel.o1)?.url : null) ??
    product.images[0]?.url ??
    null;
  const canBuy = variant.available > 0;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={mode === 'cart' ? 'Thêm vào giỏ hàng' : 'Mua ngay'}
      footer={
        <Button
          title={
            canBuy
              ? mode === 'cart'
                ? 'Thêm vào giỏ hàng'
                : 'Mua ngay'
              : 'Phân loại này đã hết hàng'
          }
          disabled={!canBuy}
          loading={busy}
          onPress={onConfirm}
        />
      }
    >
      <View style={{ gap: space.md }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Img uri={image} size={88} contentFit="contain" />
          <View style={{ flex: 1, gap: 4 }}>
            <Price value={variant.price} original={variant.originalPrice} />
            <T variant="caption">
              {canBuy ? `Kho: ${formatNumber(variant.available)}` : 'Tạm hết hàng'}
            </T>
          </View>
        </Row>
        <VariantOptions
          product={product}
          sel={sel}
          onChange={(next) => {
            onSel(next);
            const v = findVariant(product.variants, next);
            onQty(Math.min(Math.max(1, qty), Math.max(1, v?.available ?? 1)));
          }}
        />
        <Row between>
          <T variant="label">Số lượng</T>
          <QtyStepper
            value={qty}
            max={Math.max(1, variant.available)}
            onChange={onQty}
            disabled={!canBuy}
          />
        </Row>
      </View>
    </Sheet>
  );
}

/**
 * Đổi phân loại của một dòng giỏ/đơn: tải sản phẩm, chọn tổ hợp mới rồi gọi onPick(variantId).
 * Dùng ở giỏ hàng và trang đặt hàng.
 */
export function ChangeVariantSheet({
  productId,
  variantId,
  visible,
  onClose,
  onPick,
  busy,
}: {
  productId: string;
  variantId: string;
  visible: boolean;
  onClose: () => void;
  onPick: (variantId: string) => void;
  busy?: boolean;
}) {
  const product = useQuery({
    queryKey: ['shopping', 'product', productId],
    queryFn: () => api<ProductDetail>(`${API.market}/products/${productId}`),
    enabled: visible,
  });
  return (
    <Sheet visible={visible} onClose={onClose} title="Đổi phân loại">
      {product.data ? (
        <PickInner product={product.data} variantId={variantId} onPick={onPick} busy={busy} />
      ) : product.isError ? (
        <T muted>Sản phẩm này hiện không còn bán.</T>
      ) : (
        <Loading full={false} />
      )}
    </Sheet>
  );
}

function PickInner({
  product,
  variantId,
  onPick,
  busy,
}: {
  product: ProductDetail;
  variantId: string;
  onPick: (variantId: string) => void;
  busy?: boolean;
}) {
  const [sel, setSel] = useState<Selection>(() => initialSelection(product.variants, variantId));
  const v = findVariant(product.variants, sel);
  return (
    <View style={{ gap: space.md }}>
      <VariantOptions product={product} sel={sel} onChange={setSel} />
      {v ? <Price value={v.price} original={v.originalPrice} /> : null}
      <Button
        title="Xác nhận"
        loading={busy}
        disabled={!v || v.available <= 0 || v.id === variantId}
        onPress={() => v && onPick(v.id)}
      />
    </View>
  );
}
