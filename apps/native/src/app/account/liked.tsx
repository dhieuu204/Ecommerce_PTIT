import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import { Button, EmptyState, ErrorState, Ionicons, Loading, notify, T } from '@/components/ui';
import { LIKED_KEY } from '@/features/account/keys';
import { PRODUCT_KEY } from '@/features/shopping/catalog';
import { ProductCard, useGridItemWidth } from '@/features/shopping/product-card';
import { API, api } from '@/lib/api';
import type { LikedProduct } from '@/lib/engagement-types';
import { usePagedList } from '@/lib/paging';
import { blackAlpha, colors, radius, space, whiteAlpha } from '@/theme';

/** Tài khoản › Sản phẩm yêu thích (ENG-03): thẻ như trang tìm kiếm, hàng không còn bán vẫn hiện để bỏ tim */
export default function LikedProductsScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Sản phẩm yêu thích' }} />
      <LikedList />
    </RequireAuth>
  );
}

function LikedList() {
  const qc = useQueryClient();
  const width = useGridItemWidth();
  const list = usePagedList<LikedProduct>(
    [...LIKED_KEY, 'list'],
    `${API.market}/me/liked-products`,
    {},
    { pageSize: 12 },
  );
  const unlike = useMutation({
    mutationFn: (productId: string) =>
      api(`${API.market}/products/${productId}/like`, { method: 'DELETE' }),
    onSuccess: () => {
      notify('Đã bỏ khỏi yêu thích.');
      void qc.invalidateQueries({ queryKey: LIKED_KEY });
      void qc.invalidateQueries({ queryKey: PRODUCT_KEY });
    },
    onError: (e) => notify(e.message),
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.items}
      keyExtractor={(p) => p.id}
      numColumns={2}
      style={{ backgroundColor: colors.bg }}
      columnWrapperStyle={{ gap: space.sm }}
      contentContainerStyle={{ padding: space.md, gap: space.sm }}
      onEndReached={list.loadMore}
      refreshControl={
        <RefreshControl
          refreshing={list.isRefetching}
          onRefresh={() => void list.refetch()}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={
        <T variant="caption">
          Bấm “Yêu thích” ở trang sản phẩm để lưu lại; mới thả tim hiện trước.
        </T>
      }
      ListEmptyComponent={
        <EmptyState
          icon="heart-outline"
          title="Chưa có sản phẩm yêu thích"
          description="Thả tim sản phẩm bạn thích để xem lại và mua sau."
          action={
            <Button title="Khám phá sản phẩm" variant="outline" onPress={() => router.push('/')} />
          }
        />
      }
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      renderItem={({ item: p }) => {
        const removing = unlike.isPending && unlike.variables === p.id;
        return (
          <View style={{ width }}>
            <View
              pointerEvents={p.available ? 'auto' : 'none'}
              style={{ opacity: p.available ? 1 : 0.5 }}
            >
              <ProductCard product={p} width={width} />
            </View>
            {!p.available ? (
              <View
                style={{
                  position: 'absolute',
                  top: 8,
                  left: 8,
                  backgroundColor: blackAlpha(0.65),
                  borderRadius: radius.sm / 2,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                }}
              >
                <T variant="caption" color={colors.onPrimary}>
                  Không còn bán
                </T>
              </View>
            ) : null}
            <Pressable
              onPress={() => unlike.mutate(p.id)}
              disabled={removing}
              hitSlop={6}
              accessibilityLabel={`Bỏ yêu thích ${p.name}`}
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 32,
                height: 32,
                borderRadius: radius.round,
                backgroundColor: whiteAlpha(0.93),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {removing ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : (
                <Ionicons name="heart" size={18} color={colors.danger} />
              )}
            </Pressable>
          </View>
        );
      }}
    />
  );
}
