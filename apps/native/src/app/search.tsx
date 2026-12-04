/**
 * Tìm kiếm (SRC-01): ô tìm ở đầu, chip danh mục cấp 1/cấp 2, sắp xếp, lọc giá và sao, lưới kết quả cuộn vô tận.
 * Tham số: ?q=&category=<slug>&sort=. Máy chủ tìm không dấu.
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip, EmptyState, ErrorState, Ionicons, Loading, TextInput } from '@/components/ui';
import { BrowseToolbar, type BrowseFilter } from '@/features/shopping/browse';
import {
  BROWSE_SORTS,
  findCategory,
  useCategories,
  useProductList,
} from '@/features/shopping/catalog';
import { ProductGrid } from '@/features/shopping/product-card';
import type { ProductSort } from '@/lib/catalog-types';
import { colors, radius, space } from '@/theme';

export default function SearchScreen() {
  const params = useLocalSearchParams<{ q?: string; category?: string; sort?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const [q, setQ] = useState((params.q ?? '').trim());
  const [categorySlug, setCategorySlug] = useState(params.category ?? '');
  const defaultSort: ProductSort = q ? 'relevance' : 'newest';
  const [filter, setFilter] = useState<BrowseFilter & { explicit?: boolean }>({
    sort: (params.sort as ProductSort) || defaultSort,
    explicit: !!params.sort,
  });
  const sort = filter.explicit ? filter.sort : defaultSort;

  const categories = useCategories();
  const tree = categories.data ?? [];
  const found = categorySlug ? findCategory(tree, categorySlug) : null;
  const selected = found ? (found.child ?? found.parent) : null;

  const list = useProductList(
    {
      q: q || undefined,
      categoryId: selected?.id,
      sort: sort === 'relevance' && !q ? 'newest' : sort,
      minPrice: filter.minPrice,
      maxPrice: filter.maxPrice,
      minRating: filter.minRating,
    },
    !categorySlug || !categories.isPending,
  );
  const sorts: ProductSort[] = q ? ['relevance', ...BROWSE_SORTS] : BROWSE_SORTS;
  const hasFilter =
    !!selected ||
    filter.minPrice !== undefined ||
    filter.maxPrice !== undefined ||
    filter.minRating !== undefined;

  const header = (
    <View style={{ gap: space.sm, padding: space.md }}>
      {tree.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          <Chip label="Tất cả danh mục" active={!found} onPress={() => setCategorySlug('')} />
          {tree.map((c) => {
            const active = found?.parent.id === c.id;
            return (
              <Chip
                key={c.id}
                label={c.name}
                active={active}
                onPress={() => setCategorySlug(active && !found?.child ? '' : c.slug)}
              />
            );
          })}
        </ScrollView>
      ) : null}
      {found && (found.parent.children?.length ?? 0) > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {found.parent.children!.map((c) => {
            const active = found.child?.id === c.id;
            return (
              <Chip
                key={c.id}
                label={c.name}
                active={active}
                onPress={() => setCategorySlug(active ? found.parent.slug : c.slug)}
              />
            );
          })}
        </ScrollView>
      ) : null}
      <BrowseToolbar
        value={{ ...filter, sort }}
        sorts={sorts}
        total={list.isPending ? undefined : list.total}
        onChange={(next) => setFilter({ ...next, explicit: true })}
      />
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: colors.card,
                borderRadius: radius.md,
                paddingHorizontal: 10,
                width: 260,
              }}
            >
              <Ionicons name="search" size={16} color={colors.muted} />
              <TextInput
                autoFocus={!params.q && !params.category && !params.sort}
                value={text}
                onChangeText={setText}
                placeholder="Tìm sản phẩm"
                placeholderTextColor={colors.faint}
                returnKeyType="search"
                onSubmitEditing={() => {
                  setQ(text.trim());
                  setFilter((f) => ({ ...f, explicit: false }));
                }}
                style={{ flex: 1, paddingVertical: 8, color: colors.text }}
              />
            </View>
          ),
        }}
      />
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
            ) : hasFilter ? (
              <EmptyState
                icon="funnel-outline"
                title="Không có sản phẩm hợp bộ lọc"
                description={
                  q
                    ? `Không có sản phẩm nào cho “${q}” hợp bộ lọc đang chọn. Bạn thử bỏ bớt bộ lọc nhé.`
                    : 'Bạn thử bỏ bớt bộ lọc nhé.'
                }
              />
            ) : q ? (
              <EmptyState
                icon="search-outline"
                title={`Không tìm thấy “${q}”`}
                description={
                  'Kiểm tra lại chính tả, hoặc gõ ngắn hơn (ví dụ “ip” thay vì “iphone 16 pro max 256”). Gõ có dấu hay không dấu đều được.'
                }
              />
            ) : (
              <EmptyState icon="cube-outline" title="Chưa có sản phẩm nào" />
            )
          }
        />
      )}
    </>
  );
}
