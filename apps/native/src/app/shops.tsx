/**
 * Gian hàng (GET /shops), như apps/web/src/pages/catalog/shops.tsx: tìm shop theo tên, sắp xếp, lọc nơi bán và
 * shop chính hãng; mỗi thẻ kèm vài sản phẩm bán chạy. Tham số: ?q=&official=true
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Chip, EmptyState, ErrorState, Ionicons, Loading, T, TextInput } from '@/components/ui';
import { SHOPS_KEY, ShopCard } from '@/features/shopping/shop-card';
import { useDebounced } from '@/hooks/use-debounced';
import { API } from '@/lib/api';
import type { ShopListPage, ShopSort, ShopSummary } from '@/lib/catalog-types';
import { formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors, radius, space } from '@/theme';

const PAGE_SIZE = 12;
/** Mỗi thẻ shop kèm bao nhiêu sản phẩm bán chạy */
const TOP_PRODUCTS = 3;
const SORTS: Array<{ value: ShopSort; label: string }> = [
  { value: 'best_selling', label: 'Bán chạy' },
  { value: 'rating', label: 'Đánh giá cao' },
  { value: 'newest', label: 'Mới tham gia' },
];

export default function ShopsScreen() {
  const params = useLocalSearchParams<{ q?: string; official?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const q = useDebounced(text.trim());
  const [sort, setSort] = useState<ShopSort>('best_selling');
  const [location, setLocation] = useState<string | undefined>(undefined);
  const [official, setOfficial] = useState(params.official === 'true');

  const list = usePagedList<ShopSummary, ShopListPage>(
    [...SHOPS_KEY, 'directory'],
    `${API.market}/shops`,
    {
      q: q || undefined,
      location,
      official: official ? 'true' : undefined,
      sort: sort === 'best_selling' ? undefined : sort,
      products: TOP_PRODUCTS,
    },
    { pageSize: PAGE_SIZE },
  );
  const facets = list.firstPage?.facets;
  const filtered = !!q || !!location || official;

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
        }}
      >
        <Ionicons name="search" size={18} color={colors.faint} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Tìm tên shop"
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          style={{ flex: 1, paddingVertical: 10, color: colors.text }}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {SORTS.map((s) => (
          <Chip
            key={s.value}
            label={s.label}
            active={sort === s.value}
            onPress={() => setSort(s.value)}
          />
        ))}
        {facets?.official || official ? (
          <Chip
            label={`Chính hãng (${formatNumber(facets?.official ?? 0)})`}
            active={official}
            onPress={() => setOfficial(!official)}
          />
        ) : null}
      </ScrollView>
      {(facets?.locations.length ?? 0) > 1 || location ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          <Chip label="Mọi nơi" active={!location} onPress={() => setLocation(undefined)} />
          {facets?.locations.map((l) => (
            <Chip
              key={l.value}
              label={`${l.label} (${formatNumber(l.count)})`}
              active={l.value === location}
              onPress={() => setLocation(l.value === location ? undefined : l.value)}
            />
          ))}
        </ScrollView>
      ) : null}
      {!list.isPending ? <T variant="caption">{formatNumber(list.total)} shop</T> : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Gian hàng' }} />
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(s) => s.id}
          renderItem={({ item }) => <ShopCard shop={item} searching={!!q} />}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: space.md, gap: space.sm }}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          ListEmptyComponent={
            list.isPending ? (
              <Loading full={false} />
            ) : (
              <EmptyState
                icon="storefront-outline"
                title={filtered ? 'Không có shop hợp bộ lọc' : 'Chưa có shop nào'}
                description={filtered ? 'Bạn thử bỏ bớt bộ lọc hoặc gõ tên khác nhé.' : undefined}
              />
            )
          }
        />
      )}
    </>
  );
}
