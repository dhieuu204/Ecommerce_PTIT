import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { FlatList, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  T,
} from '@/components/ui';
import { FOLLOWED_KEY } from '@/features/account/keys';
import { API, api } from '@/lib/api';
import type { FollowedShop } from '@/lib/engagement-types';
import { formatDate } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

/** Tài khoản › Shop đang theo dõi (ENG-03): mới theo dõi trước, bỏ theo dõi ngay tại đây */
export default function FollowedShopsScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Shop đang theo dõi' }} />
      <FollowedList />
    </RequireAuth>
  );
}

function FollowedList() {
  const qc = useQueryClient();
  const list = usePagedList<FollowedShop>(
    [...FOLLOWED_KEY, 'list'],
    `${API.market}/me/followed-shops`,
    {},
    { pageSize: 12 },
  );
  const unfollow = useMutation({
    mutationFn: (shopId: string) =>
      api(`${API.market}/shops/${shopId}/follow`, { method: 'DELETE' }),
    onSuccess: () => {
      notify('Đã bỏ theo dõi shop.');
      void qc.invalidateQueries({ queryKey: FOLLOWED_KEY });
      void qc.invalidateQueries({ queryKey: ['shopping', 'shop-follow'] });
    },
    onError: (e) => notify(e.message),
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.items}
      keyExtractor={(s) => s.id}
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 12, gap: 10 }}
      onEndReached={list.loadMore}
      refreshControl={
        <RefreshControl
          refreshing={list.isRefetching}
          onRefresh={() => void list.refetch()}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={
        <T variant="caption">Theo dõi shop ở trang shop để quay lại nhanh khi cần mua tiếp.</T>
      }
      ListEmptyComponent={
        <EmptyState
          icon="storefront-outline"
          title="Bạn chưa theo dõi shop nào"
          description="Bấm “Theo dõi” ở trang shop yêu thích để thấy shop ở đây."
          action={
            <Button title="Khám phá sản phẩm" variant="outline" onPress={() => router.push('/')} />
          }
        />
      }
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      renderItem={({ item: s }) => (
        <Card onPress={() => router.push(`/shop/${s.id}`)} style={{ gap: 8 }}>
          <Row>
            <Img uri={s.logoUrl} size={52} rounded />
            <View style={{ flex: 1, gap: 2 }}>
              <T bold numberOfLines={1}>
                {s.name}
              </T>
              <Row gap={8}>
                {s.ratingCount > 0 ? (
                  <Row gap={2}>
                    <Ionicons name="star" size={13} color={colors.star} />
                    <T variant="caption">
                      {s.ratingAvg?.toFixed(1)} ({s.ratingCount})
                    </T>
                  </Row>
                ) : (
                  <T variant="caption">Chưa có đánh giá</T>
                )}
                {s.suspended ? (
                  <Badge label="Tạm ngừng" tone="warning" />
                ) : (
                  <T variant="caption">{s.productCount.toLocaleString('vi-VN')} sản phẩm</T>
                )}
              </Row>
            </View>
          </Row>
          <Row between>
            <T variant="caption">Theo dõi từ {formatDate(s.followedAt)}</T>
            <Row gap={6}>
              <Button
                title="Bỏ theo dõi"
                variant="ghost"
                small
                loading={unfollow.isPending && unfollow.variables === s.id}
                onPress={() => unfollow.mutate(s.id)}
              />
              <Button
                title="Xem shop"
                variant="outline"
                small
                onPress={() => router.push(`/shop/${s.id}`)}
              />
            </Row>
          </Row>
        </Card>
      )}
    />
  );
}
