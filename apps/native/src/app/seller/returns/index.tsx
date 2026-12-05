import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { PagedList } from '@/components/paged-list';
import { Badge, Card, Ionicons, Row, T, Tabs } from '@/components/ui';
import { ReturnStatusBadge } from '@/features/seller/labels';
import { SELLER_RETURNS_KEY } from '@/features/seller/queries';
import type { ReturnRequest, ReturnStatus, SellerReturnPage } from '@/lib/after-sales-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

type Tab = ReturnStatus | 'ALL';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'REQUESTED', label: 'Chờ trả lời' },
  { value: 'RECEIVED', label: 'Chờ kiểm hàng' },
  { value: 'SHIPPING_BACK', label: 'Đang gửi về' },
  { value: 'DISPUTED', label: 'Đang khiếu nại' },
  { value: 'REJECTED', label: 'Đã từ chối' },
  { value: 'REFUNDING', label: 'Đang hoàn tiền' },
  { value: 'REFUNDED', label: 'Đã hoàn tiền' },
];

/** Kênh người bán › Trả hàng (RET-02): yêu cầu trả hàng của shop, chờ trả lời sắp hết hạn lên đầu */
export default function SellerReturnsScreen() {
  // ?status= mở sẵn một trạng thái (mục "Việc đang chờ" ở trang đầu Kênh người bán)
  const params = useLocalSearchParams<{ status?: Tab }>();
  const [status, setStatus] = useState<Tab>(
    TABS.some((t) => t.value === params.status) ? (params.status as Tab) : 'ALL',
  );
  const list = usePagedList<ReturnRequest>(
    [...SELLER_RETURNS_KEY, 'list'],
    `${API.market}/shops/me/returns`,
    {
      status: status === 'ALL' ? undefined : status,
    },
  );
  const counts = (list.data?.pages[0] as SellerReturnPage | undefined)?.counts;

  return (
    <>
      <Stack.Screen options={{ title: 'Trả hàng / Hoàn tiền' }} />
      <PagedList
        list={list}
        keyOf={(r) => r.id}
        header={
          <Tabs
            value={status}
            onChange={setStatus}
            options={TABS.map((t) => ({
              ...t,
              count: t.value === 'ALL' ? undefined : counts?.[t.value] || undefined,
            }))}
          />
        }
        listHeader={
          <T variant="caption">
            Trả lời yêu cầu trong hạn (quá hạn thì tự chấp nhận). Khi hàng trả về tới shop, kiểm
            hàng rồi xác nhận để sàn hoàn tiền cho người mua.
          </T>
        }
        emptyIcon="return-up-back"
        emptyTitle="Không có yêu cầu trả hàng"
        emptyText="Người mua gửi yêu cầu từ đơn đã giao, trong hạn trước khi đơn tự hoàn tất."
        renderItem={(r) => (
          <Card onPress={() => router.push(`/seller/returns/${r.id}`)} style={{ gap: 6 }}>
            <Row between>
              <Row gap={6} wrap style={{ flex: 1 }}>
                <T bold>{r.code}</T>
                <ReturnStatusBadge status={r.status} />
                {r.paymentMethod === 'COD' ? <Badge label="COD" tone="warning" /> : null}
              </Row>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Row>
            <T numberOfLines={2}>
              {r.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
            </T>
            <T variant="caption">
              {r.reasonLabel || r.reason} · {r.buyer?.name} · {formatDateTime(r.createdAt)}
            </T>
            {r.deadline && (r.status === 'REQUESTED' || r.status === 'RECEIVED') ? (
              <T variant="caption" color={colors.warning}>
                Hạn {formatDateTime(r.deadline)}
              </T>
            ) : null}
            <Row between>
              <T variant="caption">{r.decidedRefund !== null ? 'Hoàn' : 'Hoàn tối đa'}</T>
              <T bold>{formatMoney(r.decidedRefund ?? r.refundAmount)}</T>
            </Row>
          </Card>
        )}
      />
    </>
  );
}
