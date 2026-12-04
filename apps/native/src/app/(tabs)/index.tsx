/**
 * Trang chủ khu mua hàng (apps/web/src/pages/home.tsx, bản gọn cho điện thoại): thanh tìm kiếm, danh mục,
 * các hàng sản phẩm nổi bật (bán chạy, điện thoại, đang giảm giá, laptop, hàng mới về), sản phẩm vừa xem,
 * gợi ý hôm nay (P7) và lưới sản phẩm cuộn vô tận ở cuối.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  GradientView,
  IconButton,
  Ionicons,
  Loading,
  Row,
  SectionTitle,
  T,
} from '@/components/ui';
import { useCartCount } from '@/features/shopping/cart';
import {
  clearRecentlyViewed,
  discountPercent,
  useCategories,
  useProductList,
  useProductRow,
  useRecentlyViewedIds,
  type ProductSearchParams,
} from '@/features/shopping/catalog';
import { CategoryShowcase, HeroCarousel, ServicePromises } from '@/features/shopping/home-blocks';
import { ProductCard, ProductGridStatic, ProductStrip } from '@/features/shopping/product-card';
import { API, api } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import type { HomeRecommendations } from '@/lib/catalog-types';
import { colors, radius, shadowPrimary, space } from '@/theme';

/** Một hàng sản phẩm theo tham số tìm kiếm; không có hàng thì ẩn */
function ProductRowSection({
  title,
  params,
  moreParams,
  filter,
}: {
  title: string;
  params: ProductSearchParams;
  /** Tham số khi bấm "Xem thêm" (sang trang tìm kiếm) */
  moreParams?: Record<string, string>;
  filter?: (p: { minPrice: number; originalPrice: number | null }) => boolean;
}) {
  const q = useProductRow(params, filter ? 30 : 10);
  const items = (q.data?.items ?? []).filter((p) => !filter || filter(p)).slice(0, 10);
  return (
    <ProductStrip
      title={title}
      items={items}
      loading={q.isPending}
      right={
        moreParams ? (
          <Button
            title="Xem thêm"
            variant="ghost"
            small
            onPress={() => router.push({ pathname: '/search', params: moreParams })}
          />
        ) : undefined
      }
    />
  );
}

/** Sản phẩm vừa xem và Gợi ý hôm nay (GET /recommendations/home); lỗi thì ẩn, không làm hỏng trang chủ */
function HomeRecs() {
  const session = useSession();
  const seen = useRecentlyViewedIds();
  const [limit, setLimit] = useState(20);
  const viewer = session.status === 'user' ? session.user.id : 'guest';
  const q = useQuery({
    queryKey: ['shopping', 'recommendations', 'home', viewer, seen.join(','), limit],
    queryFn: () =>
      api<HomeRecommendations>(`${API.market}/recommendations/home`, {
        query: { limit, ...(seen.length ? { seen: seen.join(',') } : {}) },
      }),
    enabled: session.status !== 'loading',
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  if (q.isError) return null;
  const recent = q.data?.recentlyViewed ?? [];
  const items = q.data?.items ?? [];
  return (
    <>
      <ProductStrip
        title="Sản phẩm vừa xem"
        items={recent.slice(0, 10)}
        right={<Button title="Xóa lịch sử" variant="ghost" small onPress={clearRecentlyViewed} />}
      />
      {q.isPending || items.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <View>
            <T variant="caption" color={colors.primary}>
              DÀNH RIÊNG CHO BẠN
            </T>
            <SectionTitle title="Gợi ý hôm nay" />
            <T variant="caption">Theo sản phẩm bạn đã xem, đã thích và giỏ hàng của bạn</T>
          </View>
          {q.isPending ? (
            <Loading full={false} />
          ) : (
            <ProductGridStatic
              items={items.map((x) => x.product)}
              reasons={Object.fromEntries(items.map((x) => [x.product.id, x.reason.text]))}
            />
          )}
          {limit < 40 && items.length >= limit ? (
            <Button
              title={q.isFetching ? 'Đang tải…' : 'Xem thêm'}
              variant="outline"
              disabled={q.isFetching}
              onPress={() => setLimit(40)}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function Header() {
  const count = useCartCount();
  const insets = useSafeAreaInsets();
  return (
    <GradientView
      style={{
        paddingHorizontal: space.md,
        paddingTop: insets.top + space.sm,
        paddingBottom: space.md,
        gap: space.sm,
      }}
    >
      <Row between>
        <T variant="title" color={colors.onPrimary} style={{ fontSize: 22, letterSpacing: 0.2 }}>
          {BRAND}
        </T>
        <Row gap={space.md}>
          <IconButton
            name="chatbubbles-outline"
            color={colors.onPrimary}
            onPress={() => router.push('/chat')}
          />
          <IconButton
            name="cart-outline"
            color={colors.onPrimary}
            badge={count.data}
            onPress={() => router.push('/cart')}
          />
        </Row>
      </Row>
      {/* Ô tìm kiếm bo góc có nút cam (thiết kế 01-header) */}
      <Pressable
        onPress={() => router.push('/search')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.card,
          borderRadius: radius.md,
          paddingLeft: 12,
          padding: 4,
        }}
      >
        <Ionicons name="search" size={18} color={colors.faint} />
        <T muted style={{ flex: 1 }} numberOfLines={1}>
          Tìm điện thoại, laptop, phụ kiện…
        </T>
        <View
          style={{
            backgroundColor: colors.primary,
            borderRadius: radius.sm - 2,
            paddingHorizontal: 14,
            paddingVertical: 7,
          }}
        >
          <T color={colors.onPrimary} bold style={{ fontSize: 13 }}>
            Tìm
          </T>
        </View>
      </Pressable>
    </GradientView>
  );
}

export default function HomeScreen() {
  const categories = useCategories();
  const tree = categories.data ?? [];
  const phones = tree.find((c) => c.slug === 'dien-thoai') ?? tree[0];
  const laptops = tree.find((c) => c.slug === 'laptop');
  const more = useProductList({ sort: 'best_selling' });

  const header = (
    <View style={{ gap: space.lg, paddingHorizontal: space.md, paddingTop: space.md }}>
      <HeroCarousel />
      <ServicePromises />
      <CategoryShowcase tree={tree} />
      {phones ? (
        <ProductRowSection
          title={`${phones.name} nổi bật`}
          params={{ categoryId: phones.id, sort: 'best_selling' }}
          moreParams={{ category: phones.slug, sort: 'best_selling' }}
        />
      ) : null}
      <ProductRowSection
        title="Đang giảm giá"
        params={{ sort: 'best_selling' }}
        filter={(p) => discountPercent(p.minPrice, p.originalPrice) > 0}
      />
      {laptops && laptops.id !== phones?.id ? (
        <ProductRowSection
          title={`${laptops.name} nổi bật`}
          params={{ categoryId: laptops.id, sort: 'best_selling' }}
          moreParams={{ category: laptops.slug, sort: 'best_selling' }}
        />
      ) : null}
      <ProductRowSection
        title="Hàng mới về"
        params={{ sort: 'newest' }}
        moreParams={{ sort: 'newest' }}
      />
      <HomeRecs />
      <SectionTitle title={`Bán chạy trên ${BRAND}`} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header />
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <FlatList
          data={more.items}
          keyExtractor={(p) => p.id}
          numColumns={2}
          ListHeaderComponent={header}
          ListHeaderComponentStyle={{ marginBottom: space.sm }}
          columnWrapperStyle={{ gap: space.sm, paddingHorizontal: space.md }}
          contentContainerStyle={{ gap: space.sm, paddingBottom: space.xl }}
          renderItem={({ item }) => <ProductCard product={item} />}
          onEndReached={more.loadMore}
          onEndReachedThreshold={0.6}
          ListFooterComponent={
            more.isFetchingNextPage || more.isPending ? <Loading full={false} /> : undefined
          }
          refreshing={categories.isRefetching || more.isRefetching}
          onRefresh={() => {
            void categories.refetch();
            void more.refetch();
          }}
        />
      </View>
      {/* Nút mở Trợ lý AI (AI-01) */}
      <Pressable
        onPress={() => router.push('/assistant')}
        accessibilityLabel="Hỏi trợ lý AI"
        style={({ pressed }) => ({
          position: 'absolute',
          right: space.md,
          bottom: space.lg,
          transform: [{ scale: pressed ? 0.94 : 1 }],
          ...shadowPrimary,
          borderRadius: radius.round,
        })}
      >
        <GradientView
          style={{
            width: 56,
            height: 56,
            borderRadius: radius.round,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="sparkles" size={26} color={colors.onPrimary} />
        </GradientView>
      </Pressable>
    </View>
  );
}
