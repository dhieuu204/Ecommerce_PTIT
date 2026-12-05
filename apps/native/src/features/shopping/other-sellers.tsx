/**
 * So giá giữa các shop ở trang sản phẩm (GET /products/{id}/sellers), như apps/web/src/components/catalog/
 * other-sellers.tsx: các shop cùng bán món này, hàng mới trước hàng cũ, rẻ trước. Dưới 2 shop hoặc lỗi thì ẩn.
 */
import { useQuery } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';
import { Avatar, Badge, Ionicons, T } from '@/components/ui';
import { API, api } from '@/lib/api';
import type { SellerListing } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cardStyle, colors, radius, space } from '@/theme';
import { formatRating, formatSold, openProduct } from './catalog';
import { OfficialBadge } from './shop-policy';

function SellerRow({ row }: { row: SellerListing }) {
  return (
    <Pressable
      disabled={row.current}
      onPress={() => openProduct(row.id)}
      accessibilityLabel={row.shop.name}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        padding: space.sm,
        borderRadius: radius.md,
        backgroundColor: row.current ? colors.primarySoft : pressed ? colors.bg : 'transparent',
      })}
    >
      <Avatar name={row.shop.name} uri={row.shop.logoUrl} size={38} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
          <T bold numberOfLines={1} style={{ fontSize: 13, color: colors.heading, flexShrink: 1 }}>
            {row.shop.name}
          </T>
          {row.shop.official ? <OfficialBadge /> : null}
          {row.current ? <Badge label="Đang xem" /> : null}
          {row.used ? <Badge label="Hàng cũ" /> : null}
          {row.bestPrice ? <Badge label="Giá thấp nhất" tone="primary" /> : null}
        </View>
        <T variant="caption" numberOfLines={1}>
          {[
            row.shop.location,
            row.ratingAvg !== null ? `★ ${formatRating(row.ratingAvg)}` : null,
            `Đã bán ${formatSold(row.soldCount)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </T>
        <T bold color={colors.primary} style={{ fontSize: 14 }}>
          {row.maxPrice > row.minPrice ? 'Từ ' : ''}
          {formatMoney(row.minPrice)}
        </T>
      </View>
      {!row.current ? <Ionicons name="chevron-forward" size={16} color={colors.faint} /> : null}
    </Pressable>
  );
}

export function OtherSellers({ productId }: { productId: string }) {
  const sellers = useQuery({
    queryKey: ['shopping', 'product-sellers', productId],
    queryFn: () => api<SellerListing[]>(`${API.market}/products/${productId}/sellers`),
    staleTime: 60_000,
  });
  const rows = sellers.data ?? [];
  if (rows.length < 2) return null;
  return (
    <View style={[cardStyle, { marginHorizontal: space.md, gap: space.xs }]}>
      <T variant="subtitle">So giá giữa các shop</T>
      <T variant="caption">{rows.length} shop đang bán, giá tính theo phân loại còn hàng</T>
      {rows.map((r) => (
        <SellerRow key={r.id} row={r} />
      ))}
    </View>
  );
}
