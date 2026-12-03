/**
 * Chi tiết sản phẩm (CAT-04, CAT-03): ảnh, giá, phân loại, voucher shop, mua (thanh dưới cố định), thẻ shop,
 * mô tả, thông số, đánh giá, gợi ý (P7), hàng khác của shop. Cùng dữ liệu với apps/web/src/pages/catalog/product.tsx;
 * giao diện kiểu cửa hàng đồ điện tử: ảnh lớn trên nền xám nhạt, chọn phiên bản ngay trên trang (không qua bảng trượt).
 */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Avatar,
  Button,
  CountBadge,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  notify,
  QtyStepper,
  SectionTitle,
  styles as ui,
  T,
  type IconName,
} from '@/components/ui';
import { notifyCartError, useAddToCart, useBuyNow, useCartCount } from '@/features/shopping/cart';
import { addRecentlyViewed, discountPercent, formatRating, formatSold, useProductRow } from '@/features/shopping/catalog';
import {
  LikeButton,
  ReportButton,
  ReviewsSection,
  ShopVouchers,
  Stars,
  useRequireLogin,
} from '@/features/shopping/engagement';
import { ProductStrip } from '@/features/shopping/product-card';
import { VariantOptions } from '@/features/shopping/variant-picker';
import { API, api, ApiError } from '@/lib/api';
import type { ProductDetail, ProductRecommendations, PublicShop } from '@/lib/catalog-types';
import { mediaUrl } from '@/lib/config';
import { formatMoney, formatNumber } from '@/lib/format';
import { findVariant, initialSelection, type Selection } from '@/lib/variants';
import { colors, radius, shadowStrong, space } from '@/theme';

export default function ProductScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const product = useQuery({
    queryKey: ['shopping', 'product', id],
    queryFn: () => api<ProductDetail>(`${API.market}/products/${id}`),
  });
  if (product.isPending) return <Loading />;
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return (
        <EmptyState
          icon="cube-outline"
          title="Sản phẩm không còn bán"
          description="Sản phẩm này đã ngừng bán, bị ẩn hoặc không tồn tại."
          action={<Button title="Về trang chủ" variant="outline" onPress={() => router.replace('/')} />}
        />
      );
    }
    return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  }
  return <ProductView key={product.data.id} product={product.data} />;
}

/** Mô tả bỏ khúc "Thông số nổi bật" (đã hiện trong bảng thông số) */
function withoutSpecs(description: string): string {
  const lines = description.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim() === 'Thông số nổi bật');
  if (at < 0) return description;
  let end = at + 1;
  while (end < lines.length && /^[-•*]\s/.test(lines[end]!.trim())) end++;
  return [...lines.slice(0, at), ...lines.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Các dòng "- Nhãn: giá trị" trong khúc "Thông số nổi bật" của mô tả */
function parseSpecs(description: string): Array<[string, string]> {
  const at = description.indexOf('Thông số nổi bật');
  if (at < 0) return [];
  return description
    .slice(at)
    .split('\n')
    .filter((l) => l.startsWith('- ') && l.includes(':'))
    .map((l) => {
      const [label, ...rest] = l.slice(2).split(':');
      return [label!.trim(), rest.join(':').trim()] as [string, string];
    });
}

const formatWeight = (g: number) =>
  g >= 1000 ? `${String(Math.round(g / 10) / 100).replace('.', ',')} kg` : `${g} g`;

function joinedFor(joinedAt: string): string {
  const days = Math.max(0, Math.floor((Date.now() - new Date(joinedAt).getTime()) / 86_400_000));
  if (days < 30) return `${days} ngày`;
  if (days < 365) return `${Math.floor(days / 30)} tháng`;
  return `${Math.floor(days / 365)} năm`;
}

/** Nút tròn trắng nổi trên ảnh (quay lại, giỏ hàng) */
function FloatButton({ icon, onPress, badge }: { icon: IconName; onPress: () => void; badge?: number }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 38,
        height: 38,
        borderRadius: radius.round,
        backgroundColor: 'rgba(255,255,255,0.92)',
        alignItems: 'center',
        justifyContent: 'center',
        ...shadowStrong,
      }}
    >
      <Ionicons name={icon} size={20} color={colors.heading} />
      {badge ? <CountBadge count={badge} style={{ position: 'absolute', top: -3, right: -3 }} /> : null}
    </Pressable>
  );
}

/** Ảnh sản phẩm: trượt ngang trên nền xám nhạt, dải ảnh nhỏ bên dưới để chọn nhanh */
function Gallery({ images, focusUrl }: { images: string[]; focusUrl: string | null }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const go = (i: number) => {
    ref.current?.scrollTo({ x: i * width, animated: true });
    setIndex(i);
  };
  // Chọn phân loại có ảnh riêng thì cuộn tới ảnh đó
  useEffect(() => {
    if (!focusUrl) return;
    const i = images.indexOf(focusUrl);
    if (i >= 0) {
      ref.current?.scrollTo({ x: i * width, animated: true });
      setIndex(i);
    }
  }, [focusUrl, images, width]);
  const list = images.length ? images : [null];
  return (
    <View style={{ backgroundColor: colors.bg }}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {list.map((u, i) => (
          <View key={`${u}-${i}`} style={{ width, height: width * 0.92, padding: space.xl, paddingTop: 64 }}>
            <Image
              source={{ uri: mediaUrl(u) }}
              style={{ flex: 1 }}
              contentFit="contain"
              transition={150}
            />
          </View>
        ))}
      </ScrollView>
      {images.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: space.md, paddingBottom: 28 }}
        >
          {images.map((u, i) => (
            <Pressable
              key={`${u}-${i}`}
              onPress={() => go(i)}
              style={{
                width: 54,
                height: 54,
                borderRadius: radius.md,
                backgroundColor: '#fff',
                borderWidth: 1.5,
                borderColor: i === index ? colors.primary : 'transparent',
                padding: 4,
              }}
            >
              <Img uri={u} style={{ flex: 1, backgroundColor: '#fff' }} contentFit="contain" />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={{ height: 20 }} />
      )}
    </View>
  );
}

/** Thẻ trắng của trang (bo 10px, đổ bóng nhẹ), có tiêu đề gạch cam nếu có */
function Block({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={[ui.card, { marginHorizontal: space.md, gap: space.md }]}>
      {title ? (
        <View style={ui.rowBetween}>
          <SectionTitle title={title} />
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Ba cam kết của sàn, hiện ngay dưới phần chọn phiên bản */
const PERKS: Array<{ icon: IconName; title: string; note: string }> = [
  { icon: 'shield-checkmark-outline', title: 'Chính hãng', note: 'Shop đã được sàn duyệt' },
  { icon: 'car-outline', title: 'Giao qua GHN', note: 'Theo dõi đơn dễ dàng' },
  { icon: 'refresh-outline', title: 'Đổi trả', note: 'Theo chính sách sàn' },
];

function ShopCard({ product }: { product: ProductDetail }) {
  const shop = useQuery({
    queryKey: ['shopping', 'shop', product.shop.id],
    queryFn: () => api<PublicShop>(`${API.market}/shops/${product.shop.id}`),
  });
  const s = shop.data;
  const open = () => router.push({ pathname: '/shop/[id]', params: { id: product.shop.id } });
  const stats: Array<[string, string]> = [
    [formatNumber(product.shop.productCount), 'Sản phẩm'],
    [s && s.ratingAvg !== null && s.ratingCount > 0 ? `${formatRating(s.ratingAvg)}★` : '–', 'Đánh giá'],
    [formatNumber(s?.followerCount ?? 0), 'Theo dõi'],
  ];
  return (
    <Block>
      <Pressable onPress={open} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={product.shop.name} uri={product.shop.logoUrl} size={50} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold numberOfLines={1} style={{ fontSize: 15, color: colors.heading }}>
            {product.shop.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="location-outline" size={12} color={colors.muted} />
            <T variant="caption">
              {s?.provinceName ? `${s.provinceName} · ` : ''}Tham gia {joinedFor(product.shop.joinedAt)}
            </T>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>
      <View style={{ flexDirection: 'row', backgroundColor: colors.bg, borderRadius: radius.md, paddingVertical: 10 }}>
        {stats.map(([v, l], i) => (
          <View
            key={l}
            style={[
              { flex: 1, alignItems: 'center', gap: 2 },
              i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
            ]}
          >
            <T bold style={{ color: colors.heading }}>
              {v}
            </T>
            <T variant="caption">{l}</T>
          </View>
        ))}
      </View>
    </Block>
  );
}

/** Thông số: 4 thông số đầu dạng ô 2 cột, bấm "Xem tất cả" mở bảng đầy đủ */
function Specs({ product, variantText }: { product: ProductDetail; variantText: string }) {
  const [open, setOpen] = useState(false);
  const specs = parseSpecs(product.description);
  const rows: Array<[string, string]> = [
    ...specs,
    ...(variantText ? ([['Phân loại', variantText]] as Array<[string, string]>) : []),
    ['Khối lượng đóng gói', formatWeight(product.weight)],
    [
      'Danh mục',
      product.category.parent ? `${product.category.parent.name} › ${product.category.name}` : product.category.name,
    ],
  ];
  const highlights = specs.slice(0, 4);
  return (
    <Block
      title="Thông số kỹ thuật"
      right={
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8}>
          <T variant="caption" color={colors.primary}>
            {open ? 'Thu gọn' : 'Xem tất cả'}
          </T>
        </Pressable>
      }
    >
      {!open && highlights.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {highlights.map(([k, v]) => (
            <View
              key={k}
              style={{ width: '48.5%', backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 2 }}
            >
              <T variant="caption" numberOfLines={1}>
                {k}
              </T>
              <T bold numberOfLines={2} style={{ fontSize: 13, color: colors.heading }}>
                {v}
              </T>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
          {rows.map(([k, v], i) => (
            <View
              key={k}
              style={{
                flexDirection: 'row',
                backgroundColor: i % 2 ? '#fff' : colors.bg,
                paddingVertical: 9,
                paddingHorizontal: 12,
                gap: 12,
              }}
            >
              <T variant="caption" style={{ width: 118, fontSize: 12.5 }}>
                {k}
              </T>
              <T style={{ flex: 1, fontSize: 13 }}>{v}</T>
            </View>
          ))}
        </View>
      )}
    </Block>
  );
}

/** Mô tả thu gọn 6 dòng, bấm để xem hết */
function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text.trim()) return null;
  return (
    <Block title="Mô tả sản phẩm">
      <T numberOfLines={open ? undefined : 6} style={{ lineHeight: 22 }}>
        {text}
      </T>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 2 }}
      >
        <T color={colors.primary} bold style={{ fontSize: 13 }}>
          {open ? 'Thu gọn' : 'Xem thêm'}
        </T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.primary} />
      </Pressable>
    </Block>
  );
}

function ProductView({ product }: { product: ProductDetail }) {
  const { variants } = product;
  const insets = useSafeAreaInsets();
  const [sel, setSel] = useState<Selection>(() => initialSelection(variants));
  const [qty, setQty] = useState(1);
  const variant = findVariant(variants, sel) ?? variants[0]!;
  const available = variant.available;
  const canBuy = available > 0;
  const percent = discountPercent(variant.price, variant.originalPrice);
  const saving = variant.originalPrice && variant.originalPrice > variant.price ? variant.originalPrice - variant.price : 0;
  const cartCount = useCartCount();
  const { check } = useRequireLogin();
  const add = useAddToCart();
  const buy = useBuyNow();
  const recs = useQuery({
    queryKey: ['shopping', 'recommendations', 'product', product.id],
    queryFn: () => api<ProductRecommendations>(`${API.market}/products/${product.id}/recommendations`),
    staleTime: 5 * 60_000,
  });
  const shopProducts = useProductRow({ shopId: product.shop.id, sort: 'best_selling' }, 11);

  const images = useMemo(() => {
    const general = product.images.filter((i) => !i.option1Value).map((i) => i.url);
    const byOption = product.images.filter((i) => i.option1Value).map((i) => i.url);
    return [...general, ...byOption];
  }, [product.images]);
  const focusUrl = sel.o1 ? (product.images.find((i) => i.option1Value === sel.o1)?.url ?? null) : null;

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
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }} showsVerticalScrollIndicator={false}>
        <Gallery images={images} focusUrl={focusUrl} />

        {/* Tên, đánh giá, giá: thẻ đè lên mép ảnh */}
        <View
          style={[
            ui.card,
            { marginHorizontal: space.md, marginTop: -space.xl - space.md, gap: space.sm, paddingTop: space.lg },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="shield-checkmark" size={13} color={colors.success} />
            <T variant="caption" color={colors.success} bold>
              Chính hãng
            </T>
            <T variant="caption" numberOfLines={1} style={{ flex: 1 }}>
              · {product.category.parent ? `${product.category.parent.name} › ` : ''}
              {product.category.name}
            </T>
          </View>
          <T variant="title" style={{ fontSize: 21, lineHeight: 28 }}>
            {product.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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
              <T style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>{formatMoney(variant.price)}</T>
              {percent > 0 ? (
                <View style={{ backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 }}>
                  <T color="#fff" bold style={{ fontSize: 12 }}>
                    -{percent}%
                  </T>
                </View>
              ) : null}
            </View>
            {saving > 0 ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <T variant="caption" style={{ textDecorationLine: 'line-through' }}>
                  {formatMoney(variant.originalPrice!)}
                </T>
                <T variant="caption" color={colors.success} bold>
                  Tiết kiệm {formatMoney(saving)}
                </T>
              </View>
            ) : null}
          </View>
        </View>

        {/* Chọn phiên bản và số lượng ngay trên trang */}
        <Block title={hasOptions ? 'Chọn phiên bản' : 'Số lượng'}>
          {hasOptions ? <VariantOptions product={product} sel={sel} onChange={setSel} /> : null}
          <View style={ui.rowBetween}>
            <View style={{ gap: 2 }}>
              {hasOptions ? <T variant="label">Số lượng</T> : null}
              <T variant="caption" color={canBuy ? colors.muted : colors.danger}>
                {canBuy ? `Còn ${formatNumber(available)} sản phẩm` : 'Phân loại này tạm hết hàng'}
              </T>
            </View>
            <QtyStepper value={qty} max={Math.max(1, available)} onChange={setQty} disabled={!canBuy} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {PERKS.map((p) => (
              <View
                key={p.title}
                style={{ flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: 8, gap: 4, alignItems: 'center' }}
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
        <Specs product={product} variantText={variantText} />
        <Description text={withoutSpecs(product.description)} />

        <ReviewsSection source="product" id={product.id} />

        <View style={{ paddingHorizontal: space.md, gap: space.lg, paddingTop: space.sm }}>
          {recs.isError ? null : (
            <>
              <ProductStrip title="Thường được mua cùng" items={recs.data?.boughtTogether ?? []} loading={recs.isPending} />
              <ProductStrip title="Phụ kiện đi kèm" items={recs.data?.accessories ?? []} loading={recs.isPending} />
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
                      router.push({ pathname: '/category/[slug]', params: { slug: product.category.slug } })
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
        <FloatButton icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <FloatButton
            icon="sparkles-outline"
            onPress={() => router.push({ pathname: '/assistant', params: { productId: product.id } })}
          />
          <FloatButton icon="bag-handle-outline" badge={cartCount.data} onPress={() => router.push('/cart')} />
        </View>
      </View>

      {/* Thanh mua cố định dưới màn hình */}
      <SafeAreaView
        edges={['bottom']}
        style={{
          backgroundColor: '#fff',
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
            router.push({ pathname: '/chat/shop/[shopId]', params: { shopId: product.shop.id, productId: product.id } })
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
          title={canBuy ? 'Mua ngay' : 'Hết hàng'}
          flex
          disabled={!canBuy}
          loading={buy.isPending}
          onPress={buyNow}
        />
      </SafeAreaView>
    </View>
  );
}
