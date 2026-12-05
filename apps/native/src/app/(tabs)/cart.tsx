/**
 * Giỏ hàng (CRT-01): hàng tách theo shop, chọn từng món/cả shop/tất cả, đổi số lượng, đổi phân loại, xóa,
 * báo tình trạng (vượt tồn, hết hàng, không còn bán), tổng tiền và Mua hàng → /checkout?items=...
 * Giống apps/web/src/pages/cart/cart.tsx.
 */
import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  confirm,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  QtyStepper,
  Screen,
  T,
} from '@/components/ui';
import {
  Checkbox,
  ShopHeader,
  SummaryBar,
  Thumb,
  VariantChip,
} from '@/features/shopping/checkout-ui';
import { useCart, useCartBulkActions, useCartItemActions } from '@/features/shopping/cart';
import { ProductStrip } from '@/features/shopping/product-card';
import { ChangeVariantSheet } from '@/features/shopping/variant-picker';
import { API, api } from '@/lib/api';
import type { Cart, CartItem, RecommendedProduct } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { variantLabel } from '@/lib/variants';
import { colors, space } from '@/theme';
import { FlashLineTag } from '@/features/shopping/flash';

/** Chọn được = chưa "không còn bán" */
const selectable = (it: CartItem) => it.state !== 'UNAVAILABLE';

export default function CartTab() {
  return (
    <RequireAuth>
      <CartScreen />
    </RequireAuth>
  );
}

function CartScreen() {
  const cart = useCart();
  if (cart.isPending) return <Loading />;
  if (cart.isError) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  if (cart.data.shops.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="cart-outline"
          title="Giỏ hàng của bạn đang trống"
          description="Cùng dạo một vòng và chọn món bạn thích nhé."
          action={<Button title="Mua sắm ngay" onPress={() => router.navigate('/')} />}
        />
        <Suggestions cart={cart.data} />
      </Screen>
    );
  }
  return (
    <CartView cart={cart.data} refetch={() => void cart.refetch()} refreshing={cart.isRefetching} />
  );
}

function CartView({
  cart,
  refetch,
  refreshing,
}: {
  cart: Cart;
  refetch: () => void;
  refreshing: boolean;
}) {
  const { select, removeMany } = useCartBulkActions();
  const items = cart.shops.flatMap((g) => g.items);
  const choosable = items.filter(selectable);
  const allSelected = choosable.length > 0 && choosable.every((it) => it.selected);
  const selectedIds = items.filter((it) => it.selected).map((it) => it.id);
  const unavailableIds = items.filter((it) => it.state === 'UNAVAILABLE').map((it) => it.id);
  const okSelected = items.filter((it) => it.selected && it.state === 'OK');
  const savings = okSelected
    .filter((it) => it.originalPrice && it.originalPrice > it.price)
    .reduce((sum, it) => sum + (it.originalPrice! - it.price) * it.quantity, 0);
  const buyIds = okSelected.map((it) => it.id);
  const blocked = items.filter(
    (it) => it.selected && (it.state === 'OUT_OF_STOCK' || it.state === 'NOT_ENOUGH_STOCK'),
  ).length;

  const removeSelected = async () => {
    const n = selectedIds.length;
    const ok = await confirm(
      `Xóa ${n} sản phẩm đã chọn?`,
      n === 1 ? 'Sản phẩm sẽ bị xóa khỏi giỏ hàng.' : 'Các sản phẩm sẽ bị xóa khỏi giỏ hàng.',
      'Xóa',
      true,
    );
    if (ok)
      removeMany.mutate(selectedIds, {
        onSuccess: () => notify(`Đã xóa ${n} sản phẩm khỏi giỏ hàng.`),
      });
  };
  const removeUnavailable = async () => {
    const n = unavailableIds.length;
    if (
      await confirm(
        'Xóa sản phẩm không còn bán?',
        `${n} sản phẩm sẽ bị xóa khỏi giỏ hàng.`,
        'Xóa',
        true,
      )
    )
      removeMany.mutate(unavailableIds, {
        onSuccess: () => notify(`Đã xóa ${n} sản phẩm khỏi giỏ hàng.`),
      });
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: `Giỏ hàng (${items.length})` }} />
      <Screen
        onRefresh={refetch}
        refreshing={refreshing}
        footer={
          <View style={{ gap: 8 }}>
            {blocked > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="alert-circle" size={14} color={colors.warning} />
                <T variant="caption" color={colors.warning} style={{ flex: 1 }}>
                  {blocked} sản phẩm đang chọn hết hàng hoặc vượt số còn lại, bạn sửa rồi mua tiếp
                  nhé.
                </T>
              </View>
            ) : null}
            <SummaryBar
              total={cart.selectedTotal}
              saved={savings}
              left={
                <Pressable
                  disabled={choosable.length === 0}
                  onPress={() =>
                    select.mutate({ itemIds: choosable.map((it) => it.id), selected: !allSelected })
                  }
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <Checkbox
                    on={allSelected}
                    disabled={choosable.length === 0}
                    onPress={() =>
                      select.mutate({
                        itemIds: choosable.map((it) => it.id),
                        selected: !allSelected,
                      })
                    }
                  />
                  <T>Tất cả</T>
                </Pressable>
              }
              button={{
                title: `Mua hàng (${buyIds.length})`,
                disabled: buyIds.length === 0,
                onPress: () =>
                  router.push({ pathname: '/checkout', params: { items: buyIds.join(',') } }),
              }}
            />
          </View>
        }
      >
        {/* Thanh công cụ: số món đã chọn, xóa nhanh */}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <T variant="caption">
            Đã chọn{' '}
            <T variant="caption" bold color={colors.heading}>
              {selectedIds.length}
            </T>{' '}
            / {items.length} sản phẩm
          </T>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {unavailableIds.length > 0 ? (
              <Pressable onPress={removeUnavailable} hitSlop={6}>
                <T variant="caption" color={colors.danger} bold>
                  Xóa hàng ngừng bán ({unavailableIds.length})
                </T>
              </Pressable>
            ) : null}
            {selectedIds.length > 0 ? (
              <Pressable
                onPress={removeSelected}
                hitSlop={6}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
              >
                <Ionicons name="trash-outline" size={13} color={colors.muted} />
                <T variant="caption" bold>
                  Xóa đã chọn
                </T>
              </Pressable>
            ) : null}
          </View>
        </View>
        {cart.shops.map((g) => (
          <ShopGroup
            key={g.shop.id}
            group={g}
            onSelect={(itemIds, selected) => select.mutate({ itemIds, selected })}
          />
        ))}
        <Suggestions cart={cart} />
      </Screen>
    </View>
  );
}

function ShopGroup({
  group,
  onSelect,
}: {
  group: Cart['shops'][number];
  onSelect: (itemIds: string[], selected: boolean) => void;
}) {
  const choosable = group.items.filter(selectable);
  const all = choosable.length > 0 && choosable.every((it) => it.selected);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <ShopHeader
        shop={group.shop}
        left={
          <Checkbox
            on={all}
            disabled={choosable.length === 0}
            onPress={() =>
              onSelect(
                choosable.map((it) => it.id),
                !all,
              )
            }
          />
        }
      />
      {group.items.map((it) => (
        <CartRow key={it.id} item={it} onToggle={() => onSelect([it.id], !it.selected)} />
      ))}
    </Card>
  );
}

function CartRow({ item, onToggle }: { item: CartItem; onToggle: () => void }) {
  const { setQuantity, setVariant, remove } = useCartItemActions(item.id);
  const [changing, setChanging] = useState(false);
  const unavailable = item.state === 'UNAVAILABLE';
  const outOfStock = item.state === 'OUT_OF_STOCK';
  const greyed = unavailable || outOfStock;
  const label = variantLabel(item, item);
  const hasOptions = !!(item.option1Name || item.option2Name);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <Checkbox on={item.selected && !unavailable} disabled={unavailable} onPress={onToggle} />
      <Thumb
        uri={item.image}
        size={84}
        dim={greyed}
        onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.productId } })}
      />
      <View style={{ flex: 1, gap: 5, alignSelf: 'stretch' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <T
            numberOfLines={2}
            style={{ flex: 1, fontSize: 13.5, lineHeight: 19, fontWeight: '600' }}
            color={greyed ? colors.muted : colors.heading}
          >
            {item.productName}
          </T>
          <Pressable
            hitSlop={8}
            onPress={() =>
              remove.mutate(undefined, {
                onSuccess: () => notify('Đã xóa sản phẩm khỏi giỏ hàng.'),
              })
            }
          >
            <Ionicons name="close" size={18} color={colors.faint} />
          </Pressable>
        </View>
        {label ? (
          <VariantChip
            label={label}
            disabled={unavailable || !hasOptions}
            onPress={() => setChanging(true)}
          />
        ) : null}
        <FlashLineTag flash={item.flash} />
        {item.state === 'NOT_ENOUGH_STOCK' ? (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <T variant="caption" color={colors.warning}>
              Chỉ còn {item.available} sản phẩm
            </T>
            <Pressable onPress={() => setQuantity.mutate(item.available)} hitSlop={6}>
              <T variant="caption" color={colors.primary} bold>
                Giảm về {item.available}
              </T>
            </Pressable>
          </View>
        ) : greyed ? (
          <Badge label={outOfStock ? 'Tạm hết hàng' : 'Không còn bán'} tone="danger" />
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            marginTop: 'auto',
          }}
        >
          <View>
            <T
              style={{ fontSize: 15, fontWeight: '800' }}
              color={greyed ? colors.muted : colors.primary}
            >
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
          {!greyed ? (
            <QtyStepper
              value={item.quantity}
              max={Math.max(item.available, 1)}
              onChange={(q) => setQuantity.mutate(q)}
            />
          ) : null}
        </View>
      </View>
      {changing ? (
        <ChangeVariantSheet
          visible
          productId={item.productId}
          variantId={item.variantId}
          busy={setVariant.isPending}
          onClose={() => setChanging(false)}
          onPick={(variantId) =>
            setVariant.mutate(variantId, {
              onSuccess: () => {
                notify('Đã đổi phân loại.');
                setChanging(false);
              },
            })
          }
        />
      ) : null}
    </View>
  );
}

/** Gợi ý mua kèm cho các món trong giỏ (GET /recommendations/cart); lỗi thì ẩn */
function Suggestions({ cart }: { cart: Cart | undefined }) {
  const cartKey = cart
    ? cart.shops
        .flatMap((g) => g.items.map((i) => i.productId))
        .sort()
        .join(',')
    : null;
  const q = useQuery({
    queryKey: ['shopping', 'recommendations', 'cart', cartKey],
    queryFn: () =>
      api<RecommendedProduct[]>(`${API.market}/recommendations/cart`, { query: { limit: 10 } }),
    enabled: cartKey !== null,
    staleTime: 60_000,
  });
  if (q.isError) return null;
  return (
    <ProductStrip
      title="Có thể bạn cũng thích"
      items={(q.data ?? []).map((x) => x.product)}
      loading={q.isPending}
    />
  );
}
