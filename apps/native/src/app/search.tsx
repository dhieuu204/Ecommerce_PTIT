/**
 * Tìm kiếm (SRC-01, SRC-02): ô tìm ở đầu, chip danh mục cấp 1/cấp 2, sắp xếp, lọc giá và sao; có từ khóa thì thêm
 * lọc hãng, nơi bán, mới/cũ, còn hàng, shop chính hãng, và câu "Đang hiện kết quả cho …" khi máy chủ sửa chính tả.
 * Tham số: ?q=&category=<slug>&sort=. Máy chủ tìm không dấu.
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip, EmptyState, ErrorState, Ionicons, Loading, T, TextInput } from '@/components/ui';
import {
  activeFilterCount,
  BrowseToolbar,
  clearFilters,
  filterQuery,
  type BrowseFilter,
} from '@/features/shopping/browse';
import {
  BROWSE_SORTS,
  findCategory,
  useCategories,
  useProductList,
} from '@/features/shopping/catalog';
import { ProductGrid } from '@/features/shopping/product-card';
import { ShopStrip } from '@/features/shopping/shop-card';
import type { ProductSort, SearchMeta } from '@/lib/catalog-types';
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
  /** Bấm "Vẫn tìm …": tìm đúng chữ đã gõ, không sửa chính tả */
  const [exact, setExact] = useState(false);

  const categories = useCategories();
  const tree = categories.data ?? [];
  const found = categorySlug ? findCategory(tree, categorySlug) : null;
  const selected = found ? (found.child ?? found.parent) : null;

  // Lọc theo kết quả tìm (hãng, nơi bán…) chỉ có nghĩa khi có từ khóa
  const query = filterQuery(q ? filter : { ...clearFilters(filter), ...priceAndRating(filter) });
  const list = useProductList(
    {
      ...query,
      q: q || undefined,
      exact: q && exact ? 'true' : undefined,
      categoryId: selected?.id,
      sort: sort === 'relevance' && !q ? 'newest' : sort,
    },
    !categorySlug || !categories.isPending,
  );
  const meta = q ? list.firstPage?.search : undefined;
  const sorts: ProductSort[] = q ? ['relevance', ...BROWSE_SORTS] : BROWSE_SORTS;
  const hasFilter = !!selected || activeFilterCount(filter) > 0;
  const search = (text: string) => {
    setQ(text.trim());
    setExact(false);
    // Từ khóa mới: bỏ các lọc theo kết quả cũ (hãng, nơi bán…), giữ danh mục, giá, sao
    setFilter((f) => ({ ...clearFilters(f), ...priceAndRating(f), explicit: false }));
  };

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
      {q ? <SearchNotice q={q} meta={meta} onExact={() => setExact(true)} /> : null}
      {q ? <ShopStrip title="Shop liên quan" q={q} limit={4} /> : null}
      <BrowseToolbar
        value={{ ...filter, sort }}
        sorts={sorts}
        total={list.isPending ? undefined : list.total}
        onChange={(next) => setFilter({ ...next, explicit: true })}
        priceRanges={selected?.priceRanges}
        searchFacets={meta?.facets}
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
                onSubmitEditing={() => search(text)}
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

/** Giữ lại giá và sao (bộ lọc dùng được cả khi không có từ khóa) */
const priceAndRating = (f: BrowseFilter) => ({
  minPrice: f.minPrice,
  maxPrice: f.maxPrice,
  minRating: f.minRating,
});

/** Câu giải thích của bộ tìm kiếm: đã sửa chính tả (kèm nút tìm đúng chữ đã gõ), đã nới điều kiện */
function SearchNotice({
  q,
  meta,
  onExact,
}: {
  q: string;
  meta: SearchMeta | undefined;
  onExact: () => void;
}) {
  if (!meta || (!meta.corrected && !meta.relaxed)) return null;
  return (
    <View style={{ gap: 4 }}>
      {meta.corrected ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Ionicons name="sparkles" size={14} color={colors.primary} style={{ marginTop: 2 }} />
          <T variant="caption" style={{ flex: 1 }}>
            Đang hiện kết quả cho{' '}
            <T variant="caption" bold color={colors.primary}>
              {meta.corrected}
            </T>
            .{' '}
            <T variant="caption" style={{ textDecorationLine: 'underline' }} onPress={onExact}>
              Vẫn tìm “{q}”
            </T>
          </T>
        </View>
      ) : null}
      {meta.relaxed ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Ionicons
            name="information-circle-outline"
            size={14}
            color={colors.accent}
            style={{ marginTop: 2 }}
          />
          <T variant="caption" style={{ flex: 1 }}>
            {meta.relaxed}
          </T>
        </View>
      ) : null}
    </View>
  );
}
