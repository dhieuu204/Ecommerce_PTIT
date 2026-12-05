/**
 * Chi tiết sản phẩm (CAT-04, CAT-03): ảnh, giá, phân loại, voucher shop, mua (thanh dưới cố định), thẻ shop,
 * mô tả, thông số, đánh giá, gợi ý (P7), hàng khác của shop. Cùng dữ liệu với apps/web/src/pages/catalog/product.tsx;
 * giao diện kiểu cửa hàng đồ điện tử: ảnh lớn trên nền xám nhạt, chọn phiên bản ngay trên trang (không qua bảng trượt).
 */
import { useAffiliateLanding } from '@/features/affiliate/hooks';
import { AffiliateLinkButton } from '@/features/affiliate/link-button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  QtyStepper,
  T,
} from '@/components/ui';
import { notifyCartError, useAddToCart, useBuyNow, useCartCount } from '@/features/shopping/cart';
import {
  addRecentlyViewed,
  discountPercent,
  formatRating,
  formatSold,
  PRODUCT_KEY,
  productKey,
  useProductRow,
} from '@/features/shopping/catalog';
import {
  LikeButton,
  ReportButton,
  ReviewsSection,
  Stars,
  useRequireLogin,
} from '@/features/shopping/engagement';
import { ShopVouchers } from '@/features/shopping/vouchers';
import {
  Block,
  Description,
  FloatButton,
  Gallery,
  PERKS,
  ShopCard,
  Specs,
} from '@/features/shopping/product-parts';
import { effectivePrice, FlashBadge, FlashStrip } from '@/features/shopping/flash';
import { OtherSellers } from '@/features/shopping/other-sellers';
import { ProductStrip } from '@/features/shopping/product-card';
import { FreeShipLine, OfficialBadge, VacationNotice } from '@/features/shopping/shop-policy';
import { VariantOptions } from '@/features/shopping/variant-picker';
import { API, api, ApiError } from '@/lib/api';
import type { ProductDetail, ProductRecommendations } from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { useSession } from '@/lib/auth';
import { withoutSpecs } from '@/lib/specs';
import { findVariant, initialSelection, type Selection } from '@/lib/variants';
import { cardStyle, colors, radius, rowBetween, space } from '@/theme';

export default function ProductScreen() {
  const { id = '', aff } = useLocalSearchParams<{ id: string; aff?: string }>();
  // Link tiếp thị của cộng tác viên: ghi lượt bấm để đơn đặt sau đó tính hoa hồng (AFF-03)
  useAffiliateLanding(aff, id ? { productId: id } : null);
  const session = useSession();
  const userId = session.status === 'user' ? session.user.id : null;
  // Chờ biết người xem rồi mới tải: máy chủ trả `liked` của đúng người đó
  const product = useQuery({
    queryKey: productKey(id, userId),
    queryFn: () => api<ProductDetail>(`${API.market}/products/${id}`),
    enabled: session.status !== 'loading',
  });
  if (product.isPending) return <Loading />;
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return (
        <EmptyState
          icon="cube-outline"
          title="Sản phẩm không còn bán"
          description="Sản phẩm này đã ngừng bán, bị ẩn hoặc không tồn tại."
          action={
            <Button title="Về trang chủ" variant="outline" onPress={() => router.replace('/')} />
          }
        />
      );
    }
    return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  }
  return <ProductView key={product.data.id} product={product.data} />;
}

function ProductView({ product }: { product: ProductDetail }) {
  const { variants } = product;
  const insets = useSafeAreaInsets();
  const [sel, setSel] = useState<Selection>(() => initialSelection(variants));
  const [qty, setQty] = useState(1);
  const variant = findVariant(variants, sel) ?? variants[0]!;
  const available = variant.available;
  // Shop tạm nghỉ (SHP-09): vẫn xem và nhắn tin được, không mua được (máy chủ cũng chặn)
  const { vacation } = product.shop;
  const canBuy = available > 0 && !vacation;
  // Giá đang bán: giá Flash khi khung đang chạy và phân loại còn suất (máy chủ tính đúng giá này ở giỏ)
  const price = effectivePrice(variant, product.flashSale);
  const percent = discountPercent(price.price, price.originalPrice);
  const saving =
    price.originalPrice && price.originalPrice > price.price
      ? price.originalPrice - price.price
      : 0;
  const qc = useQueryClient();
  // Tới giờ mở hoặc đóng khung Flash Sale: tải lại sản phẩm để giá và số suất đổi theo
  const reloadProduct = useCallback(
    () => void qc.invalidateQueries({ queryKey: [...PRODUCT_KEY, product.id] }),
    [qc, product.id],
  );
  const cartCount = useCartCount();
  const { check } = useRequireLogin();
  const add = useAddToCart();
  const buy = useBuyNow();
  const recs = useQuery({
    queryKey: ['shopping', 'recommendations', 'product', product.id],
    queryFn: () =>
      api<ProductRecommendations>(`${API.market}/products/${product.id}/recommendations`),
    staleTime: 5 * 60_000,
  });
  const shopProducts = useProductRow({ shopId: product.shop.id, sort: 'best_selling' }, 11);

  const images = useMemo(() => {
    const general = product.images.filter((i) => !i.option1Value).map((i) => i.url);
    const byOption = product.images.filter((i) => i.option1Value).map((i) => i.url);
    return [...general, ...byOption];
  }, [product.images]);
  const focusUrl = sel.o1
    ? (product.images.find((i) => i.option1Value === sel.o1)?.url ?? null)
    : null;

  // P7: ghi nhận "vừa xem" cho khối Sản phẩm vừa xem và Gợi ý hôm nay ở trang chủ
  useEffect(() => {
    addRecentlyViewed(product.id);
  }, [product.id]);

  // Đổi phân loại thì số lượng không vượt quá hàng còn
  useEffect(() => {
    setQty((q) => Math.max(1, Math.min(q, available || 1)));
  }, [available]);

  const variantText = [
    product.option1Name && variants.some((v) => v.option1Value) ? product.option1Name : null,
    product.option2Name && variants.some((v) => v.option2Value) ? product.option2Name : null,
  ]
    .filter(Boolean)
    .join(', ');
  const hasOptions = !!variantText;

  const addToCart = () => {
    if (!check()) return;
    add.mutate(
      { variantId: variant.id, quantity: Math.min(qty, available) },
      { onSuccess: () => notify('Đã thêm vào giỏ hàng'), onError: notifyCartError },
    );
  };
  const buyNow = () => {
    if (!check()) return;
    buy.mutate({ variantId: variant.id, quantity: Math.min(qty, available) });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        <Gallery images={images} focusUrl={focusUrl} />

        {/* Tên, đánh giá, giá: thẻ đè lên mép ảnh */}
        <View
          style={[
            cardStyle,
            {
              marginHorizontal: space.md,
              marginTop: -space.xl - space.md,
              gap: space.sm,
              paddingTop: space.lg,
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {/* Chỉ shop được sàn gắn nhãn "Chính hãng" (SHP-05), như web */}
            {product.shop.official ? <OfficialBadge /> : null}
            <T variant="caption" numberOfLines={1} style={{ flex: 1 }}>
              {product.category.parent ? `${product.category.parent.name} › ` : ''}
              {product.category.name}
            </T>
          </View>
          <T variant="title" style={{ fontSize: 21, lineHeight: 28 }}>
            {product.name}
          </T>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              {product.ratingAvg !== null && product.ratingCount > 0 ? (
                <>
                  <Stars value={product.ratingAvg} size={13} />
                  <T variant="caption">
                    {formatRating(product.ratingAvg)} ({formatNumber(product.ratingCount)})
                  </T>
                </>
              ) : (
                <T variant="caption">Chưa có đánh giá</T>
              )}
              <T variant="caption" color={colors.border}>
                |
              </T>
              <T variant="caption">Đã bán {formatSold(product.soldCount)}</T>
            </View>
            <LikeButton product={product} />
          </View>

          {/* Khối giá */}
          <View
            style={{
              backgroundColor: colors.primarySoft,
              borderRadius: radius.md,
              padding: space.md,
              gap: 4,
              marginTop: 2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <T style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>
                {formatMoney(price.price)}
              </T>
              {price.flash ? <FlashBadge /> : null}
              {percent > 0 ? (
                <View
                  style={{
                    backgroundColor: colors.primary,
                    borderRadius: radius.sm,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                  }}
                >
                  <T color={colors.onPrimary} bold style={{ fontSize: 12 }}>
                    -{percent}%
                  </T>
                </View>
              ) : null}
            </View>
            {saving > 0 ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <T variant="caption" style={{ textDecorationLine: 'line-through' }}>
                  {formatMoney(price.originalPrice!)}
                </T>
                <T variant="caption" color={colors.success} bold>
                  Tiết kiệm {formatMoney(saving)}
                </T>
              </View>
            ) : null}
          </View>
          {product.flashSale ? (
            <FlashStrip flash={product.flashSale} variantId={variant.id} onTimeUp={reloadProduct} />
          ) : null}
          <FreeShipLine freeShip={product.shop.freeShip} />
          <VacationNotice vacation={vacation} />
          <AffiliateLinkButton
            target={{ productId: product.id }}
            shopId={product.shop.id}
            rate={product.commissionRate}
            price={product.minPrice}
          />
        </View>

        {/* Chọn phiên bản và số lượng ngay trên trang */}
        <Block title={hasOptions ? 'Chọn phiên bản' : 'Số lượng'}>
          {hasOptions ? <VariantOptions product={product} sel={sel} onChange={setSel} /> : null}
          <View style={rowBetween}>
            <View style={{ gap: 2 }}>
              {hasOptions ? <T variant="label">Số lượng</T> : null}
              <T variant="caption" color={canBuy ? colors.muted : colors.danger}>
                {available > 0
                  ? `Còn ${formatNumber(available)} sản phẩm`
                  : 'Phân loại này tạm hết hàng'}
              </T>
            </View>
            <QtyStepper
              value={qty}
              max={Math.max(1, available)}
              onChange={setQty}
              disabled={!canBuy}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {PERKS.map((p) => (
              <View
                key={p.title}
                style={{
                  flex: 1,
                  backgroundColor: colors.bg,
                  borderRadius: radius.md,
                  padding: 8,
                  gap: 4,
                  alignItems: 'center',
                }}
              >
                <Ionicons name={p.icon} size={20} color={colors.primary} />
                <T bold center style={{ fontSize: 12, color: colors.heading }}>
                  {p.title}
                </T>
                <T variant="caption" center style={{ fontSize: 10.5 }} numberOfLines={2}>
                  {p.note}
                </T>
              </View>
            ))}
          </View>
        </Block>

        <View style={{ marginHorizontal: space.md }}>
          <ShopVouchers shopId={product.shop.id} />
        </View>

        <ShopCard product={product} />
        <OtherSellers productId={product.id} />
        <Specs product={product} variantText={variantText} />
        <Description text={withoutSpecs(product.description)} />

        <ReviewsSection source="product" id={product.id} />

        <View style={{ paddingHorizontal: space.md, gap: space.lg, paddingTop: space.sm }}>
          {recs.isError ? null : (
            <>
              <ProductStrip
                title="Thường được mua cùng"
                items={recs.data?.boughtTogether ?? []}
                loading={recs.isPending}
              />
              <ProductStrip
                title="Phụ kiện đi kèm"
                items={recs.data?.accessories ?? []}
                loading={recs.isPending}
              />
              <ProductStrip
                title="Sản phẩm tương tự"
                items={recs.data?.similar ?? []}
                loading={recs.isPending}
                right={
                  <Button
                    title="Xem thêm"
                    variant="ghost"
                    small
                    onPress={() =>
                      router.push({
                        pathname: '/category/[slug]',
                        params: { slug: product.category.slug },
                      })
                    }
                  />
                }
              />
            </>
          )}
          <ProductStrip
            title={`Sản phẩm khác của ${product.shop.name}`}
            items={(shopProducts.data?.items ?? []).filter((p) => p.id !== product.id).slice(0, 10)}
            loading={shopProducts.isPending}
          />
          <View style={{ alignItems: 'center' }}>
            <ReportButton targetType="PRODUCT" targetId={product.id} shopId={product.shop.id} />
          </View>
        </View>
      </ScrollView>

      {/* Nút nổi trên ảnh: quay lại, giỏ hàng */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: insets.top + 8,
          left: space.md,
          right: space.md,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <FloatButton
          icon="chevron-back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <FloatButton
            icon="sparkles-outline"
            onPress={() =>
              router.push({ pathname: '/assistant', params: { productId: product.id } })
            }
          />
          <FloatButton
            icon="bag-handle-outline"
            badge={cartCount.data}
            onPress={() => router.push('/cart')}
          />
        </View>
      </View>

      {/* Thanh mua cố định dưới màn hình */}
      <SafeAreaView
        edges={['bottom']}
        style={{
          backgroundColor: colors.card,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingHorizontal: space.md,
          paddingTop: space.sm,
          paddingBottom: space.sm,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
        }}
      >
        <Pressable
          onPress={() =>
            check() &&
            router.push({
              pathname: '/chat/shop/[shopId]',
              params: { shopId: product.shop.id, productId: product.id },
            })
          }
          style={{
            width: 46,
            height: 46,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={22} color={colors.heading} />
        </Pressable>
        <Button
          title="Thêm vào giỏ"
          variant="outline"
          icon="bag-add-outline"
          flex
          disabled={!canBuy}
          loading={add.isPending}
          onPress={addToCart}
        />
        <Button
          title={canBuy ? 'Mua ngay' : vacation ? 'Shop tạm nghỉ' : 'Hết hàng'}
          flex
          disabled={!canBuy}
          loading={buy.isPending}
          onPress={buyNow}
        />
      </SafeAreaView>
    </View>
  );
}
