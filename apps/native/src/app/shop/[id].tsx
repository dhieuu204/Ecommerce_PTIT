/**
 * Trang shop công khai (CAT-04, SHP-07, SHP-08), như apps/web/src/pages/catalog/shop.tsx: đầu trang (ảnh bìa, logo,
 * tên, nhãn chính hãng, nơi gửi hàng, sao, người theo dõi, Theo dõi, Chat, Báo cáo, tạm nghỉ, miễn phí ship), tab
 * Trang chủ shop (khối shop tự xếp), tab Sản phẩm (nhóm hàng, danh mục, sắp xếp, lọc, cuộn vô tận) và tab Đánh giá.
 * Shop bị đình chỉ thì ẩn hàng.
 */
import { useAffiliateLanding } from '@/features/affiliate/hooks';
import { AffiliateLinkButton } from '@/features/affiliate/link-button';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Chip,
  Img,
  EmptyState,
  ErrorState,
  Loading,
  Row,
  T,
  Tabs,
} from '@/components/ui';
import { BrowseToolbar, filterQuery, type BrowseFilter } from '@/features/shopping/browse';
import { BROWSE_SORTS, formatRating, useProductList } from '@/features/shopping/catalog';
import {
  ReportButton,
  ReviewsSection,
  useRequireLogin,
  useShopFollow,
} from '@/features/shopping/engagement';
import { ProductGrid } from '@/features/shopping/product-card';
import { ShopHome, type ShopBrowseTarget } from '@/features/shopping/shop-home';
import { FreeShipLine, OfficialBadge, VacationNotice } from '@/features/shopping/shop-policy';
import { API, api, ApiError } from '@/lib/api';
import type { PublicShop } from '@/lib/catalog-types';
import { formatNumber } from '@/lib/format';
import { colors, radius, space } from '@/theme';

export default function ShopScreen() {
  const { id = '', aff } = useLocalSearchParams<{ id: string; aff?: string }>();
  // Link shop của cộng tác viên: ghi lượt bấm (AFF-03)
  useAffiliateLanding(aff, id ? { shopId: id } : null);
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
      {shop.coverUrl ? (
        <Img
          uri={shop.coverUrl}
          style={{ width: '100%', aspectRatio: 4, borderRadius: radius.md }}
          accessibilityLabel={`Ảnh bìa ${shop.name}`}
        />
      ) : null}
      <Row gap={space.md}>
        <Avatar name={shop.name} uri={shop.logoUrl} size={60} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="subtitle" color={colors.onPrimary} numberOfLines={1}>
            {shop.name}
          </T>
          {shop.official ? <OfficialBadge /> : null}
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

type ShopTab = 'home' | 'products' | 'reviews';

function ShopView({ shop, onRefresh }: { shop: PublicShop; onRefresh: () => void }) {
  const [tab, setTab] = useState<ShopTab>('home');
  const [target, setTarget] = useState<ShopBrowseTarget>({});
  const [filter, setFilter] = useState<BrowseFilter & { explicit?: boolean }>({ sort: 'newest' });
  // Trong nhóm hàng mà chưa chọn cách sắp xếp: theo thứ tự shop xếp (như web)
  const sort = target.groupId && !filter.explicit ? undefined : filter.sort;
  const list = useProductList(
    {
      shopId: shop.id,
      groupId: target.groupId,
      categoryId: target.categoryId,
      sort,
      ...filterQuery(filter),
    },
    !shop.suspended && tab === 'products',
  );
  const browse = (next: ShopBrowseTarget) => {
    setTarget({ groupId: next.groupId, categoryId: next.categoryId });
    setFilter({ sort: next.sort ?? 'newest', explicit: !!next.sort });
    setTab('products');
  };

  const top = (
    <View style={{ gap: space.sm }}>
      <ShopHeader shop={shop} />
      {!shop.suspended ? (
        <View style={{ paddingHorizontal: space.md }}>
          <AffiliateLinkButton target={{ shopId: shop.id }} shopId={shop.id} />
        </View>
      ) : null}
      {shop.vacation || shop.freeShip ? (
        <View style={{ paddingHorizontal: space.md, gap: space.sm }}>
          <VacationNotice vacation={shop.vacation} />
          <FreeShipLine freeShip={shop.freeShip} />
        </View>
      ) : null}
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'home', label: 'Trang chủ' },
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
      {shop.suspended && tab !== 'reviews' ? (
        <ScrollView contentContainerStyle={{ gap: space.md }}>
          {top}
          <EmptyState
            icon="pause-circle-outline"
            title="Shop đang tạm ngừng bán"
            description="Sản phẩm của shop tạm thời không hiển thị. Bạn quay lại sau nhé."
          />
        </ScrollView>
      ) : tab === 'home' ? (
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
          {top}
          <View style={{ paddingHorizontal: space.md }}>
            <ShopHome shop={shop} onBrowse={browse} />
          </View>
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
              <View style={{ paddingHorizontal: space.md, gap: space.sm }}>
                {shop.groups.length + shop.categories.length > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    <Chip
                      label="Tất cả"
                      active={!target.groupId && !target.categoryId}
                      onPress={() => setTarget({})}
                    />
                    {shop.groups.map((g) => (
                      <Chip
                        key={g.id}
                        label={g.name}
                        active={target.groupId === g.id}
                        onPress={() => setTarget({ groupId: g.id })}
                      />
                    ))}
                    {shop.categories.map((c) => (
                      <Chip
                        key={c.id}
                        label={c.name}
                        active={target.categoryId === c.id}
                        onPress={() => setTarget({ categoryId: c.id })}
                      />
                    ))}
                  </ScrollView>
                ) : null}
                <BrowseToolbar
                  value={{ ...filter, sort: sort ?? filter.sort }}
                  sorts={BROWSE_SORTS}
                  total={list.isPending ? undefined : list.total}
                  onChange={(next) => setFilter({ ...next, explicit: true })}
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
