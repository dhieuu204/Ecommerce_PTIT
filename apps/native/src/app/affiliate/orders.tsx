/**
 * Khu Cộng tác viên › Đơn qua link của tôi (P7, AFF-06), như apps/web/src/pages/affiliate/orders.tsx: đơn con gắn
 * với CTV và hoa hồng chụp lúc đặt. Không có thông tin người mua. Tiền thật xem ở Ví và rút tiền.
 */
import { Stack } from 'expo-router';
import { FlatList, View } from 'react-native';
import { EmptyState, ErrorState, Img, Loading, Row, T } from '@/components/ui';
import { ShopOrderStatusBadge } from '@/features/account/orders';
import type { AffiliateOrder } from '@/lib/affiliate-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney, ratePercent } from '@/lib/format';
import type { ShopOrderStatus } from '@/lib/order-types';
import { usePagedList } from '@/lib/paging';
import { cardStyle, colors, radius, space } from '@/theme';

const PAGE_SIZE = 20;
/** Đơn không còn tính hoa hồng */
const LOST = new Set(['CANCELLED', 'FAILED', 'RETURNED', 'INCIDENT', 'INCIDENT_RESOLVED']);

export default function AffiliateOrdersScreen() {
  const list = usePagedList<AffiliateOrder>(
    ['affiliate', 'orders'],
    `${API.market}/affiliates/me/orders`,
    {},
    { pageSize: PAGE_SIZE },
  );
  return (
    <>
      <Stack.Screen options={{ title: 'Đơn qua link của tôi' }} />
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(o) => o.id}
          renderItem={({ item }) => <OrderCard o={item} />}
          ListHeaderComponent={
            <T variant="caption" style={{ paddingBottom: space.sm }}>
              Hoa hồng ghi ở đây là số dự kiến lúc đặt. Đơn hủy, giao thất bại thì không có hoa
              hồng; trả hàng thì trừ phần của món trả.
            </T>
          }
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
                icon="receipt-outline"
                title="Chưa có đơn nào qua link của bạn"
                description="Chia sẻ link sản phẩm; người mua đặt hàng thì đơn hiện ở đây."
              />
            )
          }
        />
      )}
    </>
  );
}

function OrderCard({ o }: { o: AffiliateOrder }) {
  const lost = LOST.has(o.status);
  return (
    <View style={[cardStyle, { gap: space.sm }]}>
      <Row between wrap gap={6}>
        <Row gap={6} wrap style={{ flexShrink: 1 }}>
          <T bold>{o.code}</T>
          <ShopOrderStatusBadge status={o.status as ShopOrderStatus} paid />
        </Row>
        <T
          bold
          color={lost ? colors.faint : colors.primary}
          style={lost ? { textDecorationLine: 'line-through' } : undefined}
        >
          {formatMoney(o.commission)}
        </T>
      </Row>
      <T variant="caption">
        {o.shopName} · {formatDateTime(o.createdAt)}
      </T>
      {o.items.map((i, k) => (
        <Row key={k} gap={space.sm}>
          <Img uri={i.image} size={44} style={{ borderRadius: radius.sm }} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={1}>{i.productName}</T>
            <T variant="caption">
              {i.variantName ? `${i.variantName} · ` : ''}x{i.quantity}
              {i.returnedQuantity > 0 ? ` · đã trả ${i.returnedQuantity}` : ''}
            </T>
          </View>
          {i.commission > 0 ? (
            <View style={{ alignItems: 'flex-end' }}>
              <T bold style={{ fontSize: 13 }}>
                {formatMoney(i.commission)}
              </T>
              <T variant="caption">{ratePercent(i.commissionRate)}</T>
            </View>
          ) : (
            <T variant="caption">Không có hoa hồng</T>
          )}
        </Row>
      ))}
    </View>
  );
}
