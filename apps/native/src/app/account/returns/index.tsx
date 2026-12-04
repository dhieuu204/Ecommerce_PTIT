import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import { Card, EmptyState, ErrorState, Img, Loading, Row, T, Tabs } from '@/components/ui';
import { ReturnStatusBadge } from '@/features/account/after-sales';
import { RETURNS_KEY } from '@/features/account/keys';
import type { ReturnRequest, ReturnStatus } from '@/lib/after-sales-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors, radius } from '@/theme';

const FILTERS: Array<{ value: ReturnStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'REQUESTED', label: 'Chờ shop trả lời' },
  { value: 'SHIPPING_BACK', label: 'Đang gửi trả' },
  { value: 'DISPUTED', label: 'Đang khiếu nại' },
  { value: 'REFUNDING', label: 'Đang hoàn tiền' },
  { value: 'REFUNDED', label: 'Đã hoàn tiền' },
];

/** Tài khoản › Trả hàng/Hoàn tiền (RET-01..04): các yêu cầu của tôi, mới nhất trước */
export default function ReturnsScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Trả hàng/Hoàn tiền' }} />
      <ReturnList />
    </RequireAuth>
  );
}

function ReturnList() {
  const [status, setStatus] = useState<ReturnStatus | 'ALL'>('ALL');
  const list = usePagedList<ReturnRequest>(
    [...RETURNS_KEY, 'list'],
    `${API.market}/returns`,
    { status: status === 'ALL' ? undefined : status },
    { pageSize: 10 },
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs value={status} options={FILTERS} onChange={setStatus} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(r) => r.id}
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
            <T variant="caption">
              Gửi yêu cầu từ trang chi tiết đơn đã giao, trong hạn trước khi đơn tự hoàn tất.
            </T>
          }
          ListEmptyComponent={
            <EmptyState
              icon="return-down-back-outline"
              title="Chưa có yêu cầu trả hàng"
              description="Khi bạn gửi yêu cầu trả hàng, tình hình xử lý hiện ở đây."
            />
          }
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          renderItem={({ item: r }) => (
            <Card onPress={() => router.push(`/account/returns/${r.id}`)} style={{ gap: 8 }}>
              <Row between>
                <Row style={{ flex: 1 }}>
                  <Img uri={r.shop.logoUrl} size={22} rounded />
                  <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
                    {r.shop.name}
                  </T>
                </Row>
                <ReturnStatusBadge status={r.status} />
              </Row>
              <Row style={{ alignItems: 'flex-start' }}>
                <Img uri={r.items[0]?.image} size={52} style={{ borderRadius: radius.sm }} />
                <View style={{ flex: 1 }}>
                  <T numberOfLines={2}>
                    {r.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                  </T>
                  <T variant="caption">
                    {r.code} · {r.reasonLabel || r.reason} · {formatDateTime(r.createdAt)}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T variant="caption">{r.decidedRefund !== null ? 'Hoàn' : 'Hoàn tối đa'}</T>
                  <T bold color={colors.primary}>
                    {formatMoney(r.decidedRefund ?? r.refundAmount)}
                  </T>
                </View>
              </Row>
            </Card>
          )}
        />
      )}
    </View>
  );
}
