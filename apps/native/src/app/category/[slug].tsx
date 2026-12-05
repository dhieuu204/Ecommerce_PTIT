/**
 * Trang danh mục (CAT-04): cấp 1 gồm hàng của mọi danh mục con; chip chuyển nhanh giữa các danh mục con; lọc giá
 * theo mức của danh mục, sao, hãng (CAT-05) và thông số (CAT-06) như web.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip, EmptyState, ErrorState, Loading } from '@/components/ui';
import {
  activeFilterCount,
  BrowseToolbar,
  filterQuery,
  type BrowseFilter,
} from '@/features/shopping/browse';
import {
  BROWSE_SORTS,
  findCategory,
  useCategories,
  useCategoryFilters,
  useProductList,
} from '@/features/shopping/catalog';
import { ProductGrid } from '@/features/shopping/product-card';
import type { ProductSort } from '@/lib/catalog-types';
import { space } from '@/theme';

export default function CategoryScreen() {
  const { slug = '', sort } = useLocalSearchParams<{ slug: string; sort?: string }>();
  const categories = useCategories();
  const [filter, setFilter] = useState<BrowseFilter>({ sort: (sort as ProductSort) || 'newest' });
  const found = findCategory(categories.data, slug);
  const current = found ? (found.child ?? found.parent) : null;
  // Hãng và thông số mỗi danh mục một khác: đổi danh mục thì bỏ, giữ sắp xếp và giá (như web)
  useEffect(() => {
    setFilter((f) => ({ ...f, brand: undefined, specs: undefined }));
  }, [current?.id]);
  const query = filterQuery(filter);
  const list = useProductList({ categoryId: current?.id, sort: filter.sort, ...query }, !!current);
  const filters = useCategoryFilters({
    categoryId: current?.id,
    brand: query.brand,
    specs: query.specs,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    minRating: query.minRating,
  });

  if (categories.isPending) return <Loading />;
  if (categories.isError)
    return <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />;
  if (!found || !current) {
    return (
      <EmptyState
        icon="folder-open-outline"
        title="Không tìm thấy danh mục"
        description="Danh mục này không có hoặc đã được ẩn. Bạn thử chọn danh mục khác nhé."
      />
    );
  }
  const { parent, child } = found;
  const go = (s: string) => router.setParams({ slug: s });

  const header = (
    <View style={{ gap: space.sm, padding: space.md }}>
      {(parent.children?.length ?? 0) > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          <Chip label={`Tất cả ${parent.name}`} active={!child} onPress={() => go(parent.slug)} />
          {parent.children!.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              active={child?.id === c.id}
              onPress={() => go(c.slug)}
            />
          ))}
        </ScrollView>
      ) : null}
      <BrowseToolbar
        value={filter}
        sorts={BROWSE_SORTS}
        total={list.isPending ? undefined : list.total}
        onChange={setFilter}
        priceRanges={current.priceRanges}
        categoryFilters={filters.data}
      />
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: current.name }} />
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <ProductGrid
          items={list.items}
          header={header}
          onEndReached={list.loadMore}
          loadingMore={list.isFetchingNextPage}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          empty={
            list.isPending ? (
              <Loading full={false} />
            ) : (
              <EmptyState
                icon="cube-outline"
                title="Chưa có sản phẩm"
                description={
                  activeFilterCount(filter)
                    ? 'Không có sản phẩm hợp bộ lọc đang chọn. Bạn thử bỏ bớt bộ lọc nhé.'
                    : 'Danh mục này chưa có sản phẩm nào đang bán.'
                }
              />
            )
          }
        />
      )}
    </>
  );
}
