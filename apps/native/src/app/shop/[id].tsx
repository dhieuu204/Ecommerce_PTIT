/**
 * Trang shop công khai: đầu trang (logo, tên, nơi gửi hàng, sao, người theo dõi, Theo dõi, Chat, Báo cáo),
 * voucher của shop, tab Sản phẩm (sắp xếp, lọc, cuộn vô tận) và tab Đánh giá. Shop bị đình chỉ thì ẩn hàng.
 */
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Loading,
  Row,
  T,
  Tabs,
} from '@/components/ui';
import { BrowseToolbar, type BrowseFilter } from '@/features/shopping/browse';
import { BROWSE_SORTS, formatRating, useProductList } from '@/features/shopping/catalog';
import {
  ReportButton,
  ReviewsSection,
  ShopVouchers,
  useRequireLogin,
  useShopFollow,
} from '@/features/shopping/engagement';
import { ProductGrid } from '@/features/shopping/product-card';
import { API, api, ApiError } from '@/lib/api';
import type { PublicShop } from '@/lib/catalog-types';
import { formatNumber } from '@/lib/format';
import { colors, radius, space } from '@/theme';

export default function ShopScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const shop = useQuery({
    queryKey: ['shopping', 'public-shop', id],
    queryFn: () => api<PublicShop>(`${API.market}/shops/${id}`),
  });
  if (shop.isPending) return <Loading />;
  if (shop.isError) {
    if (shop.error instanceof ApiError && shop.error.status === 404) {
      return (
        <EmptyState
          icon="storefront-outline"
          title="Không tìm thấy shop"
          description="Shop này không tồn tại."
        />
      );
    }
    return <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />;
  }
  return <ShopView shop={shop.data} onRefresh={() => void shop.refetch()} />;
}

function ShopHeader({ shop }: { shop: PublicShop }) {
  const { followerCount, button } = useShopFollow(shop);
  const { check } = useRequireLogin();
  return (
    <View style={{ backgroundColor: colors.primary, padding: space.md, gap: space.md }}>
      <Row gap={space.md}>
        <Avatar name={shop.name} uri={shop.logoUrl} size={60} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="subtitle" color={colors.onPrimary} numberOfLines={1}>
            {shop.name}
          </T>
          {shop.suspended ? <Badge label="Tạm ngừng bán" tone="warning" /> : null}
          {shop.provinceName ? (
            <T variant="caption" color={colors.onPrimary}>
              Gửi hàng từ {shop.provinceName}
            </T>
          ) : null}
        </View>
      </Row>
      <Row between>
        {!shop.suspended ? <Stat label="Sản phẩm" value={formatNumber(shop.productCount)} /> : null}
        <Stat
          label="Đánh giá"
          value={
            shop.ratingAvg !== null && shop.ratingCount > 0
              ? `${formatRating(shop.ratingAvg)} (${formatNumber(shop.ratingCount)})`
              : 'Chưa có'
          }
        />
        <Stat label="Người theo dõi" value={formatNumber(followerCount)} />
      </Row>
      <Row>
        {button}
        <Button
          small
          variant="secondary"
          icon="chatbubble-ellipses-outline"
          title="Chat"
          onPress={() =>
            check() && router.push({ pathname: '/chat/shop/[shopId]', params: { shopId: shop.id } })
          }
        />
        <View style={{ flex: 1 }} />
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: radius.sm,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <ReportButton targetType="SHOP" targetId={shop.id} shopId={shop.id} />
        </View>
      </Row>
      {shop.description ? (
        <T variant="caption" color={colors.onPrimary} numberOfLines={3}>
          {shop.description}
        </T>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <T bold color={colors.onPrimary}>
        {value}
      </T>
      <T variant="caption" color={colors.onPrimary}>
        {label}
      </T>
    </View>
  );
}

function ShopView({ shop, onRefresh }: { shop: PublicShop; onRefresh: () => void }) {
  const [tab, setTab] = useState<'products' | 'reviews'>('products');
  const [filter, setFilter] = useState<BrowseFilter>({ sort: 'best_selling' });
  const list = useProductList(
    {
      shopId: shop.id,
      sort: filter.sort,
      minPrice: filter.minPrice,
      maxPrice: filter.maxPrice,
      minRating: filter.minRating,
    },
    !shop.suspended && tab === 'products',
  );

  const top = (
    <View style={{ gap: space.sm }}>
      <ShopHeader shop={shop} />
      {!shop.suspended ? (
        <View style={{ paddingHorizontal: space.md }}>
          <ShopVouchers shopId={shop.id} />
        </View>
      ) : null}
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          {
            value: 'products',
            label: 'Sản phẩm',
            count: shop.suspended ? undefined : shop.productCount,
          },
          { value: 'reviews', label: 'Đánh giá', count: shop.ratingCount || undefined },
        ]}
      />
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: shop.name }} />
      {shop.suspended && tab === 'products' ? (
        <ScrollView contentContainerStyle={{ gap: space.md }}>
          {top}
          <EmptyState
            icon="pause-circle-outline"
            title="Shop đang tạm ngừng bán"
            description="Sản phẩm của shop tạm thời không hiển thị. Bạn quay lại sau nhé."
          />
        </ScrollView>
      ) : tab === 'reviews' ? (
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
          {top}
          <View style={{ paddingHorizontal: space.md }}>
            <ReviewsSection source="shop" id={shop.id} />
          </View>
        </ScrollView>
      ) : (
        <ProductGrid
          items={list.items}
          header={
            <View style={{ gap: space.sm }}>
              {top}
              <View style={{ paddingHorizontal: space.md }}>
                <BrowseToolbar
                  value={filter}
                  sorts={BROWSE_SORTS}
                  total={list.isPending ? undefined : list.total}
                  onChange={setFilter}
                />
              </View>
            </View>
          }
          onEndReached={list.loadMore}
          loadingMore={list.isFetchingNextPage}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => {
            onRefresh();
            void list.refetch();
          }}
          empty={
            list.isPending ? (
              <Loading full={false} />
            ) : list.isError ? (
              <ErrorState error={list.error} onRetry={() => void list.refetch()} />
            ) : (
              <EmptyState
                icon="cube-outline"
                title="Chưa có sản phẩm"
                description="Shop chưa có sản phẩm nào hợp bộ lọc."
              />
            )
          }
        />
      )}
    </>
  );
}
