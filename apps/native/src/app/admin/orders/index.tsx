import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T, Tabs } from '@/components/ui';
import { ShopOrderStatusBadge } from '@/features/account/orders';
import { AdminList, SearchBar } from '@/features/admin/parts';
import { useDebounced } from '@/hooks/use-debounced';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { AdminTab, Order } from '@/lib/order-types';

const TABS: Array<{ value: AdminTab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'UNPAID', label: 'Chờ thanh toán' },
  { value: 'PROCESSING', label: 'Đang xử lý' },
  { value: 'TO_SHIP', label: 'Chờ giao hàng' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
  { value: 'INCIDENT', label: 'Sự cố GHN' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

/** Quản trị › Đơn hàng (ORD-02, SHIP-04, SUPPORT): tra cứu theo mã đơn, xác nhận sự cố GHN */
export default function AdminOrdersScreen() {
  const [tab, setTab] = useState<AdminTab>('ALL');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen options={{ title: 'Đơn hàng' }} />
      <AdminList<Order>
        queryKey={['admin', 'orders']}
        path={`${API.market}/admin/orders`}
        query={{ tab, q: q || undefined }}
        keyOf={(o) => o.id}
        emptyIcon="receipt-outline"
        emptyTitle="Không có đơn nào"
        header={
          <>
            <Tabs value={tab} onChange={setTab} options={TABS} />
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Mã đơn tổng hoặc đơn con…"
            />
          </>
        }
        renderItem={(o) => (
          <Card onPress={() => router.push(`/admin/orders/${o.id}`)} style={{ gap: 6 }}>
            <Row between>
              <T bold>{o.code}</T>
              <T bold>{formatMoney(o.total)}</T>
            </Row>
            <T variant="caption">
              {o.buyer?.name} · {formatDateTime(o.createdAt)}
            </T>
            <Row wrap gap={6}>
              {o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED' ? (
                <Badge label="Chưa trả" tone="warning" />
              ) : null}
              {o.shopOrders.map((so) => (
                <ShopOrderStatusBadge
                  key={so.id}
                  status={so.status}
                  paid={o.paymentStatus !== 'UNPAID'}
                />
              ))}
            </Row>
          </Card>
        )}
      />
    </RequirePermission>
  );
}
