/** Thẻ sản phẩm và các khối hiển thị nhiều sản phẩm (lưới 2 cột, hàng cuộn ngang) */
import type { ReactElement, ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Img, Ionicons, Loading, Row, SectionTitle, T } from '@/components/ui';
import type { ProductCardData } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { blackAlpha, colors, radius, shadow, space, whiteAlpha } from '@/theme';
import { discountPercent, formatRating, formatSold, openProduct } from './catalog';
import { cardPrice, FlashBadge } from './flash';

/** Một thẻ sản phẩm: ảnh vuông, tên 2 dòng, giá, sao, đã bán. `reason`: dòng lý do gợi ý (P7) */
export function ProductCard({
  product: p,
  width,
  reason,
}: {
  product: ProductCardData;
  width?: number;
  reason?: string;
}) {
  // Đang Flash Sale thì hiện giá Flash như web (máy chủ cũng tính giá này ở giỏ và khi đặt hàng)
  const price = cardPrice(p);
  const pct = discountPercent(price.price, price.originalPrice);
  const rated = p.ratingAvg !== null && p.ratingCount > 0;
  return (
    <Pressable
      onPress={() => openProduct(p.id)}
      style={({ pressed }) => [
        {
          backgroundColor: colors.card,
          borderRadius: radius.card,
          padding: 6,
          ...shadow,
        },
        pressed && { opacity: 0.92, transform: [{ scale: 0.98 }] },
        width ? { width } : { flex: 1 },
      ]}
    >
      {/* Ảnh trong khung nền xám nhạt, có lề */}
      <View
        style={{
          backgroundColor: colors.neutralSoft,
          borderRadius: radius.md,
          padding: 10,
          overflow: 'hidden',
        }}
      >
        <Img
          uri={p.image}
          style={{ width: '100%', aspectRatio: 1, backgroundColor: 'transparent' }}
          contentFit="contain"
        />
        {pct > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: 6,
              left: 6,
              backgroundColor: colors.primary,
              borderRadius: radius.sm - 2,
              paddingHorizontal: 6,
              paddingVertical: 2,
            }}
          >
            <T color={colors.onPrimary} bold style={{ fontSize: 11 }}>
              -{pct}%
            </T>
          </View>
        ) : null}
        {!p.inStock ? (
          <View
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: whiteAlpha(0.65),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                backgroundColor: blackAlpha(0.7),
                borderRadius: radius.sm,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <T color={colors.onPrimary} bold style={{ fontSize: 12 }}>
                Tạm hết hàng
              </T>
            </View>
          </View>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4, gap: 3, flex: 1 }}>
        <T
          numberOfLines={2}
          style={{
            minHeight: 36,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: '600',
            color: colors.heading,
          }}
        >
          {p.name}
        </T>
        <T
          color={colors.primary}
          style={{ fontSize: 16, fontWeight: '800', letterSpacing: -0.2, marginTop: 2 }}
        >
          {formatMoney(price.price)}
        </T>
        {price.originalPrice && price.originalPrice > price.price ? (
          <T
            variant="caption"
            style={{ fontSize: 11.5, textDecorationLine: 'line-through', color: colors.faint }}
          >
            {formatMoney(price.originalPrice)}
          </T>
        ) : null}
        {price.flash ? <FlashBadge /> : null}
        {/* sao · đã bán */}
        <Row gap={4} style={{ marginTop: 2 }}>
          {rated ? (
            <>
              <Ionicons name="star" size={11} color={colors.star} />
              <T
                variant="caption"
                style={{ fontSize: 11.5, color: colors.text, fontWeight: '600' }}
              >
                {formatRating(p.ratingAvg!)}
              </T>
              <View
                style={{
                  width: 3,
                  height: 3,
                  borderRadius: radius.round,
                  backgroundColor: colors.faint,
                }}
              />
            </>
          ) : null}
          <T variant="caption" style={{ fontSize: 11.5 }}>
            Đã bán {formatSold(p.soldCount)}
          </T>
        </Row>
        {reason ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Ionicons name="sparkles" size={11} color={colors.primary} />
            <T
              variant="caption"
              color={colors.primary}
              numberOfLines={1}
              style={{ flex: 1, fontSize: 11 }}
            >
              {reason}
            </T>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Chiều rộng một thẻ trong lưới 2 cột */
export function useGridItemWidth() {
  const { width } = useWindowDimensions();
  return (width - space.md * 2 - space.sm) / 2;
}

/**
 * Lưới 2 cột cuộn dọc, tải thêm khi tới cuối (dùng cho danh mục, tìm kiếm, trang shop).
 * `header`: phần đầu danh sách (bộ lọc, thông tin shop...).
 */
export function ProductGrid({
  items,
  onEndReached,
  loadingMore,
  header,
  empty,
  onRefresh,
  refreshing,
}: {
  items: ProductCardData[];
  onEndReached?: () => void;
  loadingMore?: boolean;
  header?: ReactElement;
  empty?: ReactElement;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  return (
    <FlatList
      data={items}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: space.sm, paddingHorizontal: space.md }}
      contentContainerStyle={{ gap: space.sm, paddingBottom: space.xl }}
      renderItem={({ item }) => <ProductCard product={item} />}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={loadingMore ? <Loading full={false} /> : undefined}
      onRefresh={onRefresh}
      refreshing={refreshing ?? false}
    />
  );
}

/** Lưới 2 cột không cuộn (đặt trong ScrollView của trang) */
export function ProductGridStatic({
  items,
  reasons,
}: {
  items: ProductCardData[];
  reasons?: Record<string, string>;
}) {
  const w = useGridItemWidth();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map((p) => (
        <ProductCard key={p.id} product={p} width={w} reason={reasons?.[p.id]} />
      ))}
    </View>
  );
}

/** Hàng sản phẩm cuộn ngang có tiêu đề; rỗng thì ẩn */
export function ProductStrip({
  title,
  items,
  loading,
  right,
}: {
  title: string;
  items: ProductCardData[];
  loading?: boolean;
  right?: ReactNode;
}) {
  if (!loading && items.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Row between>
        <SectionTitle title={title} />
        {right}
      </Row>
      {loading ? (
        <Loading full={false} />
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {items.map((p) => (
            <ProductCard key={p.id} product={p} width={140} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
