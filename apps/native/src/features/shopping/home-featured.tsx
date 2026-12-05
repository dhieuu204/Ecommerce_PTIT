/**
 * Hai khối trang chủ admin xếp được (ADM-04), như apps/web/src/components/home/home-shops.tsx (FeaturedShops) và
 * home-spotlight.tsx (ProductSpotlight), sắp lại cho màn điện thoại:
 * - Shop nổi bật: tối đa 3 shop có hàng bán chạy nhất, kèm số liệu và vài món bán chạy của shop.
 * - Sản phẩm tiêu điểm: một sản phẩm ảnh lớn (admin chọn, hoặc hàng bán chạy có nhiều màu), chọn màu và dung
 *   lượng, thông số nổi bật, Mua ngay / Thêm vào giỏ.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import {
  Avatar,
  Button,
  Img,
  Ionicons,
  notify,
  Row,
  SectionTitle,
  T,
  type IconName,
} from '@/components/ui';
import { useMarketConfig } from '@/hooks/use-public-config';
import { API, api } from '@/lib/api';
import type { ProductCardData, ProductDetail, PublicShop } from '@/lib/catalog-types';
import { isColorOption, swatchColor } from '@/lib/color-swatch';
import { formatMoney } from '@/lib/format';
import { descriptionSpecs } from '@/lib/specs';
import type { Page } from '@/lib/types';
import {
  findVariant,
  group1Choices,
  group2Choices,
  initialSelection,
  pickGroup1,
  type Selection,
} from '@/lib/variants';
import { cardStyle, colors, radius, space } from '@/theme';
import { notifyCartError, useAddToCart, useBuyNow } from './cart';
import { discountPercent, formatRating, formatSold, openProduct } from './catalog';
import { useRequireLogin, useShopFollow } from './engagement';
import { openShop } from './shop-card';
import { OfficialBadge } from './shop-policy';

/** Hàng bán chạy dùng chung cho hai khối, như HOME_BEST_SELLING của web */
const BEST_SELLING = { sort: 'best_selling', pageSize: 40 } as const;

function useBestSelling(enabled = true) {
  return useQuery({
    queryKey: ['shopping', 'home-best-selling'],
    queryFn: () => api<Page<ProductCardData>>(`${API.market}/products`, { query: BEST_SELLING }),
    enabled,
    staleTime: 60_000,
  });
}

// ----- Shop nổi bật -----

/** "Mới tham gia", "5 tháng", "2 năm" */
function joinedFor(joinedAt: string): string {
  const months = Math.floor((Date.now() - new Date(joinedAt).getTime()) / (30.44 * 86_400_000));
  if (months < 1) return 'Mới tham gia';
  if (months < 12) return `${months} tháng`;
  return `${Math.floor(months / 12)} năm`;
}

/** Các shop có hàng bán chạy nhất (tối đa 3); shop nào cũng đã được sàn duyệt */
export function FeaturedShops({ title }: { title: string | null }) {
  const q = useBestSelling();
  const products = q.data?.items ?? [];
  const shopIds = [...new Set(products.map((p) => p.shop.id))].slice(0, 3);
  const shops = useQueries({
    queries: shopIds.map((id) => ({
      queryKey: ['shopping', 'public-shop', id],
      queryFn: () => api<PublicShop>(`${API.market}/shops/${id}`),
      staleTime: 60_000,
    })),
  });
  if (q.isError || (q.data && shopIds.length === 0)) return null;
  const ready = shops.flatMap((s) => (s.data ? [s.data] : []));
  if (ready.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle title={title ?? 'Shop nổi bật'} />
      {ready.map((shop) => (
        <FeaturedShopCard
          key={shop.id}
          shop={shop}
          products={products.filter((p) => p.shop.id === shop.id).slice(0, 3)}
        />
      ))}
    </View>
  );
}

function FeaturedShopCard({ shop, products }: { shop: PublicShop; products: ProductCardData[] }) {
  const follow = useShopFollow(shop);
  const rated = shop.ratingAvg !== null && shop.ratingCount > 0;
  return (
    <View style={[cardStyle, { padding: 0, overflow: 'hidden' }]}>
      {shop.coverUrl ? (
        <Img uri={shop.coverUrl} style={{ width: '100%', aspectRatio: 3 }} />
      ) : (
        <View style={{ height: 48, backgroundColor: colors.primarySoft }} />
      )}
      <View style={{ padding: space.md, gap: space.sm }}>
        <Row gap={space.sm}>
          <Pressable onPress={() => openShop(shop.id)}>
            <Avatar uri={shop.logoUrl} name={shop.name} size={48} />
          </Pressable>
          <Pressable style={{ flex: 1, gap: 2 }} onPress={() => openShop(shop.id)}>
            <Row gap={4}>
              <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
                {shop.name}
              </T>
              {shop.official ? <OfficialBadge /> : null}
            </Row>
            <Row gap={4}>
              <Ionicons name="shield-checkmark" size={13} color={colors.success} />
              <T variant="caption">
                Shop đã kiểm duyệt{shop.provinceName ? ` · ${shop.provinceName}` : ''}
              </T>
            </Row>
          </Pressable>
          {follow.button}
        </Row>
        <Row between>
          <Stat
            value={rated ? `★ ${formatRating(shop.ratingAvg!)}` : '—'}
            label={rated ? `${formatSold(shop.ratingCount)} đánh giá` : 'Chưa có đánh giá'}
          />
          <Stat value={formatSold(shop.productCount)} label="Sản phẩm" />
          <Stat value={formatSold(follow.followerCount)} label="Theo dõi" />
          <Stat value={joinedFor(shop.joinedAt)} label="Tham gia" />
        </Row>
        {products.length > 0 ? (
          <>
            <Row between>
              <T variant="caption" bold>
                Bán chạy của shop
              </T>
              <Pressable onPress={() => openShop(shop.id)} hitSlop={8}>
                <T variant="caption" bold color={colors.primary}>
                  Xem tất cả ›
                </T>
              </Pressable>
            </Row>
            <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
              {products.map((p) => (
                <Pressable key={p.id} style={{ flex: 1, gap: 4 }} onPress={() => openProduct(p.id)}>
                  <Img
                    uri={p.image}
                    contentFit="contain"
                    style={{
                      width: '100%',
                      aspectRatio: 1,
                      borderRadius: radius.md,
                      backgroundColor: colors.bg,
                    }}
                  />
                  <T variant="caption" numberOfLines={2}>
                    {p.name.replace(/^(Điện thoại|Máy tính bảng|Laptop)\s+/i, '')}
                  </T>
                  <T bold color={colors.primary} style={{ fontSize: 13 }}>
                    {formatMoney(p.minPrice)}
                  </T>
                </Pressable>
              ))}
            </Row>
          </>
        ) : null}
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <T bold numberOfLines={1}>
        {value}
      </T>
      <T variant="caption" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

// ----- Sản phẩm tiêu điểm -----

/** Nhóm thông số nổi bật: chọn dòng theo nhãn, mỗi nhóm một icon */
const SPEC_GROUPS: Array<{ match: RegExp; icon: IconName }> = [
  { match: /chip|cpu/i, icon: 'hardware-chip-outline' },
  { match: /camera/i, icon: 'camera-outline' },
  { match: /kích thước màn hình|màn hình/i, icon: 'phone-portrait-outline' },
  { match: /pin/i, icon: 'battery-half-outline' },
];

/** Tối đa 4 thông số theo thứ tự chip, camera, màn hình, pin; thiếu nhóm nào thì bỏ nhóm đó */
function highlightSpecs(product: ProductDetail) {
  const specs = product.specs.length ? product.specs : descriptionSpecs(product.description);
  return SPEC_GROUPS.flatMap(({ match, icon }) => {
    const s = specs.find((x) => match.test(x.label));
    return s ? [{ ...s, icon }] : [];
  });
}

/** Ảnh theo màu đang chọn; màu không có ảnh riêng thì dùng ảnh chung */
function imagesFor(product: ProductDetail, color: string | null): string[] {
  const own = product.images.filter((i) => i.option1Value === color).map((i) => i.url);
  if (own.length) return own;
  const common = product.images.filter((i) => i.option1Value === null).map((i) => i.url);
  return common.length ? common : product.images.map((i) => i.url);
}

function useSpotlightProduct(id: string | null) {
  return useQuery({
    queryKey: ['shopping', 'spotlight', id],
    queryFn: () => api<ProductDetail>(`${API.market}/products/${id!}`),
    enabled: !!id,
  });
}

/** Đăng bán trong khoảng này thì gắn nhãn "Mới đăng bán" */
const NEW_DAYS = 45;

export function ProductSpotlight({ productId }: { productId: string | null }) {
  // Admin chưa chọn, hoặc sản phẩm đã chọn không còn bán: lấy hàng bán chạy có nhiều màu
  const chosen = useSpotlightProduct(productId);
  const useBestSeller = !productId || chosen.isError;
  const list = useBestSelling(useBestSeller);
  const pick = list.data?.items.find(
    (p) =>
      p.inStock && p.option1Values.length >= 2 && isColorOption(p.option1Name, p.option1Values),
  );
  const fallback = useSpotlightProduct(useBestSeller ? (pick?.id ?? null) : null);
  const detail = useBestSeller ? fallback : chosen;
  if (!detail.data) return null;
  return <SpotlightCard key={detail.data.id} product={detail.data} />;
}

function SpotlightCard({ product }: { product: ProductDetail }) {
  const { width } = useWindowDimensions();
  const returnDays = useMarketConfig()?.settings.complete_days;
  const [sel, setSel] = useState<Selection>(() => initialSelection(product.variants));
  const [imageIndex, setImageIndex] = useState(0);
  const variant = findVariant(product.variants, sel);
  const choices1 = group1Choices(product.variants);
  const sizes = product.option2Name ? group2Choices(product.variants, sel) : [];
  const images = useMemo(() => imagesFor(product, sel.o1), [product, sel.o1]);
  const image = images[Math.min(imageIndex, images.length - 1)] ?? null;
  const specs = useMemo(() => highlightSpecs(product), [product]);
  const price = variant?.price ?? product.minPrice;
  const original = variant?.originalPrice ?? null;
  const percent = discountPercent(price, original);
  const available = variant?.available ?? 0;
  const showSwatches = isColorOption(
    product.option1Name,
    choices1.map((c) => c.value),
  );
  const isNew = Date.now() - new Date(product.createdAt).getTime() < NEW_DAYS * 86_400_000;
  const { check } = useRequireLogin();
  const add = useAddToCart();
  const buy = useBuyNow();
  const pending = add.isPending || buy.isPending;
  const disabled = !variant || available <= 0 || pending;

  const addToCart = () => {
    if (!variant || !check()) return;
    add.mutate(
      { variantId: variant.id, quantity: 1 },
      { onSuccess: () => notify(`Đã thêm vào giỏ: ${product.name}`), onError: notifyCartError },
    );
  };

  return (
    <View style={[cardStyle, { padding: 0, overflow: 'hidden' }]}>
      <View style={{ backgroundColor: colors.bg, padding: space.md }}>
        <Row
          gap={6}
          wrap
          style={{ position: 'absolute', top: space.sm, left: space.sm, zIndex: 1 }}
        >
          {isNew ? (
            <View
              style={{
                backgroundColor: colors.primary,
                borderRadius: radius.sm,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              <T bold color={colors.onPrimary} style={{ fontSize: 11 }}>
                Mới đăng bán
              </T>
            </View>
          ) : null}
          {product.shop.official ? <OfficialBadge /> : null}
        </Row>
        <Pressable onPress={() => openProduct(product.id)}>
          <Img
            uri={image}
            contentFit="contain"
            style={{ width: width - space.md * 4, aspectRatio: 1, alignSelf: 'center' }}
            accessibilityLabel={`${product.name}${sel.o1 ? `, màu ${sel.o1}` : ''}`}
          />
        </Pressable>
        {images.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Row gap={6}>
              {images.slice(0, 5).map((src, i) => (
                <Pressable
                  key={src}
                  onPress={() => setImageIndex(i)}
                  accessibilityLabel={`Ảnh ${i + 1}`}
                  style={{
                    borderWidth: src === image ? 2 : 1,
                    borderColor: src === image ? colors.primary : colors.border,
                    borderRadius: radius.md,
                    padding: 2,
                    backgroundColor: colors.card,
                  }}
                >
                  <Img uri={src} size={48} contentFit="contain" />
                </Pressable>
              ))}
            </Row>
          </ScrollView>
        ) : null}
      </View>

      <View style={{ padding: space.md, gap: space.sm }}>
        <T variant="caption" bold color={colors.primary}>
          SẢN PHẨM TIÊU ĐIỂM
        </T>
        <T variant="subtitle">{product.name}</T>
        <Row wrap gap={8}>
          {product.ratingAvg !== null && product.ratingCount > 0 ? (
            <T variant="caption">
              <T variant="caption" color={colors.accent}>
                ★
              </T>{' '}
              {formatRating(product.ratingAvg)} ({product.ratingCount} đánh giá)
            </T>
          ) : null}
          {product.soldCount > 0 ? (
            <T variant="caption">Đã bán {formatSold(product.soldCount)}</T>
          ) : null}
          <Pressable onPress={() => openShop(product.shop.id)} hitSlop={6}>
            <T variant="caption" bold>
              {product.shop.name}
            </T>
          </Pressable>
        </Row>

        <View
          style={{
            backgroundColor: colors.primarySoft,
            borderRadius: radius.md,
            padding: space.sm,
          }}
        >
          <Row wrap gap={8} style={{ alignItems: 'flex-end' }}>
            <T variant="title" color={colors.primary}>
              {formatMoney(price)}
            </T>
            {percent > 0 ? (
              <>
                <T variant="caption" style={{ textDecorationLine: 'line-through' }}>
                  {formatMoney(original!)}
                </T>
                <T bold color={colors.primary}>
                  -{percent}%
                </T>
              </>
            ) : null}
          </Row>
          {percent > 0 ? (
            <T variant="caption">Tiết kiệm {formatMoney(original! - price)} so với giá gốc</T>
          ) : null}
        </View>

        {sizes.length > 0 ? (
          <View style={{ gap: 6 }}>
            <T bold>{product.option2Name}</T>
            <Row wrap gap={6}>
              {sizes.map((s) => {
                const on = s.value === sel.o2;
                const v = findVariant(product.variants, { o1: sel.o1, o2: s.value });
                return (
                  <Pressable
                    key={s.value}
                    disabled={s.disabled}
                    onPress={() => setSel({ ...sel, o2: s.value })}
                    accessibilityState={{ selected: on, disabled: s.disabled }}
                    style={{
                      minWidth: '30%',
                      alignItems: 'center',
                      borderWidth: 1,
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primarySoft : colors.card,
                      borderRadius: radius.md,
                      paddingVertical: 6,
                      paddingHorizontal: 8,
                      opacity: s.disabled ? 0.4 : 1,
                    }}
                  >
                    <T bold color={on ? colors.primary : colors.text}>
                      {s.value}
                    </T>
                    <T variant="caption">
                      {s.disabled ? 'Hết hàng' : v ? formatMoney(v.price) : ''}
                    </T>
                  </Pressable>
                );
              })}
            </Row>
          </View>
        ) : null}

        {choices1.length > 0 && product.option1Name ? (
          <View style={{ gap: 6 }}>
            <T bold>
              {product.option1Name}: <T muted>{sel.o1}</T>
            </T>
            <Row wrap gap={6}>
              {choices1.map((c) => {
                const on = c.value === sel.o1;
                const swatch = showSwatches ? swatchColor(c.value) : null;
                return (
                  <Pressable
                    key={c.value}
                    disabled={c.disabled}
                    onPress={() => {
                      setSel(pickGroup1(product.variants, sel, c.value));
                      setImageIndex(0);
                    }}
                    accessibilityState={{ selected: on, disabled: c.disabled }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      borderWidth: 1,
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primarySoft : colors.card,
                      borderRadius: radius.md,
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      opacity: c.disabled ? 0.4 : 1,
                    }}
                  >
                    {swatch ? (
                      <View
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: radius.round,
                          backgroundColor: swatch,
                          borderWidth: 1,
                          borderColor: colors.border,
                        }}
                      />
                    ) : null}
                    <T bold={on} color={on ? colors.primary : colors.text}>
                      {c.value}
                    </T>
                  </Pressable>
                );
              })}
            </Row>
          </View>
        ) : null}

        {specs.length > 0 ? (
          <Row
            wrap
            gap={space.sm}
            style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}
          >
            {specs.map((s) => (
              <Row key={s.label} gap={6} style={{ width: '47%' }}>
                <Ionicons name={s.icon} size={20} color={colors.text} />
                <View style={{ flex: 1 }}>
                  <T variant="caption" numberOfLines={1}>
                    {s.label}
                  </T>
                  <T bold numberOfLines={2} style={{ fontSize: 13 }}>
                    {s.value}
                  </T>
                </View>
              </Row>
            ))}
          </Row>
        ) : null}

        <Row gap={space.sm}>
          <Button
            flex
            title={available > 0 ? 'Mua ngay' : 'Tạm hết hàng'}
            disabled={disabled}
            loading={buy.isPending}
            onPress={() => variant && check() && buy.mutate({ variantId: variant.id, quantity: 1 })}
          />
          <Button
            variant="outline"
            icon="cart-outline"
            title="Thêm giỏ"
            disabled={disabled}
            loading={add.isPending}
            onPress={addToCart}
          />
        </Row>
        <Row between>
          <T
            variant="caption"
            bold={available > 0 && available <= 5}
            color={available > 0 && available <= 5 ? colors.primary : undefined}
          >
            {available > 0 && available <= 5
              ? `Chỉ còn ${available} sản phẩm`
              : 'Còn hàng, sẵn sàng giao'}
          </T>
          <Pressable onPress={() => openProduct(product.id)} hitSlop={8}>
            <T variant="caption" bold color={colors.primary}>
              Xem chi tiết ›
            </T>
          </Pressable>
        </Row>

        <Row
          wrap
          gap={12}
          style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}
        >
          {[
            ...(product.shop.official
              ? [{ icon: 'shield-checkmark-outline' as IconName, text: 'Shop chính hãng' }]
              : []),
            ...(returnDays
              ? [
                  {
                    icon: 'return-down-back-outline' as IconName,
                    text: `Trả hàng lỗi trong ${returnDays} ngày`,
                  },
                ]
              : []),
            { icon: 'car-outline' as IconName, text: 'Giao hàng qua GHN' },
          ].map((x) => (
            <Row key={x.text} gap={4}>
              <Ionicons name={x.icon} size={14} color={colors.primary} />
              <T variant="caption">{x.text}</T>
            </Row>
          ))}
        </Row>
      </View>
    </View>
  );
}
