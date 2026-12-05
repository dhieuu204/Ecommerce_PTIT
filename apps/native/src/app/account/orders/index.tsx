import { REORDERABLE, ReorderButton } from '@/features/account/reorder';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  Row,
  T,
  Tabs,
} from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { ORDERS_KEY } from '@/features/account/keys';
import { OrderItemRow, RefundBadge, ShopOrderStatusBadge } from '@/features/account/orders';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { BuyerTab, Order } from '@/lib/order-types';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

const TABS: Array<{ value: BuyerTab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'UNPAID', label: 'Chờ thanh toán' },
  { value: 'PROCESSING', label: 'Đang xử lý' },
  { value: 'TO_SHIP', label: 'Chờ giao hàng' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

/** Tài khoản › Đơn mua (ORD-02, SHIP-03): đơn tổng mới nhất trước, mỗi đơn chia theo shop */
export default function OrdersScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Đơn mua' }} />
      <OrderList />
    </RequireAuth>
  );
}

function OrderList() {
  // ?tab= mở sẵn một trạng thái (lối tắt ở tab "Tôi")
  const params = useLocalSearchParams<{ tab?: BuyerTab }>();
  const [tab, setTab] = useState<BuyerTab>(
    TABS.some((t) => t.value === params.tab) ? (params.tab as BuyerTab) : 'ALL',
  );
  const list = usePagedList<Order>(
    [...ORDERS_KEY, 'list'],
    `${API.market}/orders`,
    { tab },
    { pageSize: 10 },
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs value={tab} options={TABS} onChange={setTab} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 12, gap: 12 }}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              onRefresh={() => void list.refetch()}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="receipt-outline"
              title="Chưa có đơn hàng"
              description="Đơn bạn đặt sẽ hiện ở đây."
              action={<Button title="Mua sắm ngay" onPress={() => router.navigate('/')} />}
            />
          }
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          renderItem={({ item }) => <OrderCard order={item} />}
        />
      )}
    </View>
  );
}

function OrderCard({ order }: { order: Order }) {
  const paid = order.paymentStatus !== 'UNPAID';
  const toReceive = order.shopOrders.some((so) => so.canConfirmReceived);
  const left = useCountdown(order.canPay ? order.payBefore : null);
  const open = () => router.push(`/account/orders/${order.id}`);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Row
        between
        style={{ backgroundColor: colors.subtle, paddingHorizontal: 12, paddingVertical: 8 }}
      >
        <T variant="caption">
          <T variant="caption" bold color={colors.text}>
            {order.code}
          </T>{' '}
          | {formatDateTime(order.createdAt)}
        </T>
        {order.canPay && left ? (
          <Row gap={4}>
            <Ionicons name="time-outline" size={14} color={colors.primary} />
            <T variant="caption" color={colors.primary}>
              Còn {left} để thanh toán
            </T>
          </Row>
        ) : order.status === 'CANCELLED' ? (
          <T variant="caption">Đã hủy</T>
        ) : order.status === 'COMPLETED' ? (
          <T variant="caption" color={colors.success}>
            Hoàn tất
          </T>
        ) : order.paymentMethod === 'COD' ? (
          <T variant="caption" color={colors.warning}>
            Thanh toán khi nhận hàng
          </T>
        ) : null}
      </Row>
      {order.shopOrders.map((so, i) => (
        <View key={so.id}>
          {i > 0 ? <Divider /> : null}
          <Pressable onPress={open} style={{ padding: 12, gap: 10 }}>
            <Row between>
              <Row style={{ flex: 1 }}>
                <Img uri={so.shop.logoUrl} size={22} rounded />
                <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
                  {so.shop.name}
                </T>
              </Row>
              <Row gap={4}>
                <RefundBadge status={so.refundStatus} />
                <ShopOrderStatusBadge status={so.status} paid={paid} />
              </Row>
            </Row>
            {so.items.slice(0, 2).map((it) => (
              <OrderItemRow key={it.id} item={it} link={false} />
            ))}
            {so.items.length > 2 ? (
              <T variant="caption">và {so.items.length - 2} sản phẩm khác</T>
            ) : null}
          </Pressable>
          {REORDERABLE.includes(so.status) ? (
            <View style={{ alignItems: 'flex-end', paddingHorizontal: 12, paddingBottom: 12 }}>
              <ReorderButton shopOrderId={so.id} />
            </View>
          ) : null}
        </View>
      ))}
      <Divider />
      <Row between style={{ padding: 12 }}>
        <T muted>
          Tổng thanh toán{' '}
          <T bold color={colors.primary} style={{ fontSize: 17 }}>
            {formatMoney(order.total)}
          </T>
        </T>
        <Row gap={6}>
          {order.canPay ? <Button title="Thanh toán" small onPress={open} /> : null}
          {toReceive ? <Button title="Đã nhận hàng" small onPress={open} /> : null}
          {!order.canPay && !toReceive ? (
            <Button title="Xem chi tiết" variant="secondary" small onPress={open} />
          ) : null}
        </Row>
      </Row>
    </Card>
  );
}
