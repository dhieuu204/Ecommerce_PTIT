/**
 * Thẻ shop (GET /shops), như ShopTiles và ShopDirectoryCard của web: logo, tên, nhãn chính hãng, nơi bán, số liệu,
 * vài sản phẩm bán chạy. `ShopStrip`: dải shop cuộn ngang (trang chủ, kết quả tìm kiếm).
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar, Button, Img, Row, SectionTitle, T } from '@/components/ui';
import { API, api } from '@/lib/api';
import type { ShopListPage, ShopSummary } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cardStyle, colors, radius, space } from '@/theme';
import { formatRating, formatSold, openProduct } from './catalog';
import { OfficialBadge } from './shop-policy';

export const SHOPS_KEY = ['shopping', 'shops'] as const;

export const openShop = (id: string) => router.push({ pathname: '/shop/[id]', params: { id } });

/** "Mới tham gia", "5 tháng", "2 năm" */
function joinedFor(joinedAt: string): string {
  const months = Math.floor((Date.now() - new Date(joinedAt).getTime()) / (30.44 * 86_400_000));
  if (months < 1) return 'Mới tham gia';
  if (months < 12) return `Tham gia ${months} tháng`;
  return `Tham gia ${Math.floor(months / 12)} năm`;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T bold style={{ fontSize: 13, color: colors.heading }}>
        {value}
      </T>
      <T variant="caption" style={{ fontSize: 11 }}>
        {label}
      </T>
    </View>
  );
}

/** Thẻ shop đầy đủ (trang Gian hàng). `searching`: hiện số sản phẩm khớp từ khóa */
export function ShopCard({ shop, searching }: { shop: ShopSummary; searching?: boolean }) {
  const rated = shop.ratingAvg !== null && shop.ratingCount > 0;
  return (
    <View style={[cardStyle, { gap: space.sm }]}>
      <Pressable onPress={() => openShop(shop.id)} accessibilityLabel={shop.name}>
        <Row gap={space.sm}>
          <Avatar name={shop.name} uri={shop.logoUrl} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={6}>
              <T bold numberOfLines={1} style={{ flexShrink: 1, color: colors.heading }}>
                {shop.name}
              </T>
              {shop.official ? <OfficialBadge /> : null}
            </Row>
            <T variant="caption" numberOfLines={1}>
              {[shop.location, joinedFor(shop.joinedAt)].filter(Boolean).join(' · ')}
            </T>
            {searching ? (
              <T variant="caption" color={colors.primary}>
                {shop.matchedCount} sản phẩm phù hợp
              </T>
            ) : null}
          </View>
        </Row>
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: colors.bg,
          borderRadius: radius.md,
          paddingVertical: 8,
        }}
      >
        <Stat
          value={rated ? `★ ${formatRating(shop.ratingAvg!)}` : '—'}
          label={rated ? `${formatSold(shop.ratingCount)} đánh giá` : 'Chưa có'}
        />
        <Stat value={formatSold(shop.productCount)} label="Sản phẩm" />
        <Stat value={formatSold(shop.soldCount)} label="Đã bán" />
        <Stat value={formatSold(shop.followerCount)} label="Theo dõi" />
      </View>
      {shop.topProducts.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {shop.topProducts.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => openProduct(p.id)}
              accessibilityLabel={p.name}
              style={{ flex: 1, gap: 2 }}
            >
              <Img
                uri={p.image}
                style={{ width: '100%', aspectRatio: 1, borderRadius: radius.md }}
                contentFit="contain"
              />
              <T bold color={colors.primary} style={{ fontSize: 12 }}>
                {formatMoney(p.minPrice)}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Ô shop gọn trong dải cuộn ngang */
function ShopTile({ shop, searching }: { shop: ShopSummary; searching: boolean }) {
  const count = searching
    ? `${shop.matchedCount} sản phẩm phù hợp`
    : `${shop.productCount} sản phẩm`;
  return (
    <Pressable
      onPress={() => openShop(shop.id)}
      accessibilityLabel={shop.name}
      style={[cardStyle, { width: 240, flexDirection: 'row', alignItems: 'center', gap: space.sm }]}
    >
      <Avatar name={shop.name} uri={shop.logoUrl} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={4}>
          <T bold numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: colors.heading }}>
            {shop.name}
          </T>
          {shop.official ? <OfficialBadge /> : null}
        </Row>
        <T variant="caption" numberOfLines={1}>
          {shop.location ? `${shop.location} · ${count}` : count}
        </T>
        <T variant="caption" numberOfLines={1}>
          {shop.ratingAvg !== null ? `★ ${formatRating(shop.ratingAvg)} · ` : ''}Đã bán{' '}
          {formatSold(shop.soldCount)}
        </T>
      </View>
    </Pressable>
  );
}

/**
 * Dải shop cuộn ngang. `q`: chỉ shop liên quan tới từ khóa; `shops`: shop đã chọn sẵn (khối trang chủ admin chọn).
 * Không có shop hoặc lỗi tải thì ẩn, vì đây là phần phụ.
 */
export function ShopStrip({
  title,
  q,
  limit,
  shops: chosen,
}: {
  title: string;
  q?: string;
  limit: number;
  shops?: ShopSummary[];
}) {
  const params = { q: q || undefined, pageSize: limit };
  const shops = useQuery({
    queryKey: [...SHOPS_KEY, params],
    queryFn: () => api<ShopListPage>(`${API.market}/shops`, { query: params }),
    staleTime: 60_000,
    enabled: !chosen,
  });
  const items = chosen ?? shops.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Row between>
        <SectionTitle title={title} />
        <Button
          title="Xem tất cả"
          variant="ghost"
          small
          onPress={() => router.push({ pathname: '/shops', params: q ? { q } : {} })}
        />
      </Row>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {items.map((s) => (
          <ShopTile key={s.id} shop={s} searching={!!q} />
        ))}
      </ScrollView>
    </View>
  );
}
