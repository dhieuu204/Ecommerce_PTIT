import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T } from '@/components/ui';
import { RETURN_STATUS, ReturnStatusBadge } from '@/features/account/after-sales';
import { AdminList, FilterChips, SearchBar } from '@/features/admin/parts';
import { useDebounced } from '@/hooks/use-debounced';
import type { ReturnRequest, ReturnStatus } from '@/lib/after-sales-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';

const FILTERS: Array<ReturnStatus | 'ALL'> = [
  'ALL',
  'REQUESTED',
  'SHIPPING_BACK',
  'RECEIVED',
  'DISPUTED',
  'REFUNDING',
  'REFUNDED',
  'CLOSED',
  'CANCELLED',
];

/** Quản trị › Trả hàng (RET-01..04, SUPPORT): tra cứu mọi yêu cầu, xác nhận kiện trả thất lạc */
export default function AdminReturnsScreen() {
  const [status, setStatus] = useState<ReturnStatus | 'ALL'>('ALL');
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen options={{ title: 'Yêu cầu trả hàng' }} />
      <AdminList<ReturnRequest>
        queryKey={['admin', 'returns']}
        path={`${API.market}/admin/returns`}
        query={{ status: status === 'ALL' ? undefined : status, q: q || undefined }}
        keyOf={(r) => r.id}
        emptyIcon="return-up-back-outline"
        emptyTitle="Không có yêu cầu trả hàng nào"
        header={
          <>
            <SearchBar value={text} onChange={setText} placeholder="Mã yêu cầu hoặc mã đơn con" />
            <FilterChips
              value={status}
              onChange={setStatus}
              options={FILTERS.map((f) => ({
                value: f,
                label: f === 'ALL' ? 'Tất cả' : RETURN_STATUS[f].label,
              }))}
            />
          </>
        }
        renderItem={(r) => (
          <Card onPress={() => router.push(`/admin/returns/${r.id}`)} style={{ gap: 6 }}>
            <Row between>
              <T bold>
                {r.code} · {r.shopOrderCode}
              </T>
              <T bold>{formatMoney(r.decidedRefund ?? r.refundAmount)}</T>
            </Row>
            <Row wrap gap={6}>
              <ReturnStatusBadge status={r.status} />
              {r.shipment?.status === 'LOST' && r.status === 'SHIPPING_BACK' ? (
                <Badge label="Kiện trả thất lạc" tone="danger" />
              ) : null}
              {r.actions.canResolveFailedShipment ? (
                <Badge label="Vận đơn trả lỗi quá hạn" tone="danger" />
              ) : null}
            </Row>
            <T variant="caption">
              {r.shop.name} · {r.buyer?.name} · {r.reasonLabel || r.reason} ·{' '}
              {formatDateTime(r.createdAt)}
            </T>
          </Card>
        )}
      />
    </RequirePermission>
  );
}
