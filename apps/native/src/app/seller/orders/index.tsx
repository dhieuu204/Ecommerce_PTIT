import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PagedList } from '@/components/paged-list';
import { Badge, Card, Field, IconButton, Ionicons, Row, T, Tabs } from '@/components/ui';
import { ExportOrdersSheet, OrdersBulkBar, SelectBox } from '@/features/seller/bulk';
import { ProductThumb } from '@/features/seller/ui';
import { RefundBadge, ShopOrderStatusBadge } from '@/features/seller/labels';
import { SELLER_ORDERS_KEY } from '@/features/seller/queries';
import { timeLeft } from '@/lib/vn-time';
import { useDebounced } from '@/hooks/use-debounced';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { SellerOrder, SellerOrderPage, ShopOrderStatus } from '@/lib/order-types';
import { usePagedList } from '@/lib/paging';
import { colors, space } from '@/theme';

type Tab = ShopOrderStatus | 'ALL';
/** `rare` = chỉ hiện khi có đơn hoặc đang chọn (đỡ rối thanh tab) */
const TABS: Array<{ value: Tab; label: string; rare?: boolean }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'TO_CONFIRM', label: 'Chờ xác nhận' },
  { value: 'CONFIRMED', label: 'Chờ lấy hàng' },
  { value: 'CANCEL_REQUESTED', label: 'Yêu cầu hủy', rare: true },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'DELIVERED', label: 'Đã giao' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
  { value: 'RETURNING', label: 'Đang hoàn', rare: true },
  { value: 'RETURNED', label: 'Chờ nhận hàng hoàn', rare: true },
  { value: 'FAILED', label: 'Giao thất bại', rare: true },
  { value: 'INCIDENT', label: 'Sự cố', rare: true },
  { value: 'INCIDENT_RESOLVED', label: 'Đã xử lý sự cố', rare: true },
  { value: 'PENDING', label: 'Chờ thanh toán / duyệt' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

/** Việc shop cần làm ở đơn này */
const NEXT_ACTION: Partial<Record<ShopOrderStatus, string>> = {
  TO_CONFIRM: 'Xác nhận đơn',
  CANCEL_REQUESTED: 'Trả lời yêu cầu',
  RETURNED: 'Nhận hàng hoàn',
};

/**
 * Kênh người bán › Đơn hàng (ORD-02, ORD-03, SHP-12): đơn con của shop theo trạng thái; ở tab Chờ xác nhận chọn
 * nhiều đơn để xác nhận một lần.
 */
export default function SellerOrdersScreen() {
  // ?status= mở sẵn một trạng thái (ô "Việc cần làm" ở trang đầu Kênh người bán)
  const params = useLocalSearchParams<{ status?: Tab }>();
  const [status, setStatus] = useState<Tab>(
    TABS.some((t) => t.value === params.status) ? (params.status as Tab) : 'ALL',
  );
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [selected, setSelected] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  const list = usePagedList<SellerOrder>(
    [...SELLER_ORDERS_KEY, 'list'],
    `${API.market}/shops/me/orders`,
    {
      status: status === 'ALL' ? undefined : status,
      q,
    },
  );
  const counts = (list.data?.pages[0] as SellerOrderPage | undefined)?.counts;
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;
  const tabs = TABS.filter(
    (t) => !t.rare || t.value === status || !!counts?.[t.value as ShopOrderStatus],
  ).map((t) => ({
    value: t.value,
    label: t.label,
    count: t.value === 'ALL' ? total : counts?.[t.value],
  }));

  // Xác nhận nhiều đơn: chỉ ở tab Chờ xác nhận, chỉ giữ lựa chọn còn nhìn thấy
  const picking = status === 'TO_CONFIRM';
  const rows = list.items;
  const chosen = picking
    ? selected.filter((id) => rows.some((o) => o.id === id && o.status === 'TO_CONFIRM'))
    : [];
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const toggle = (id: string) =>
    setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Đơn hàng',
          headerRight: () => (
            <IconButton
              name="document-text-outline"
              color={colors.onPrimary}
              accessibilityLabel="Xuất Excel"
              onPress={() => setExporting(true)}
            />
          ),
        }}
      />
      <PagedList
        list={list}
        keyOf={(o) => o.id}
        header={
          <>
            <Tabs value={status} onChange={setStatus} options={tabs} />
            <View style={{ padding: space.md, backgroundColor: colors.card }}>
              <Field
                placeholder="Tìm mã đơn…"
                value={search}
                onChangeText={setSearch}
                autoCapitalize="characters"
              />
              {picking && rows.length > 0 ? (
                <View style={{ marginTop: space.sm }}>
                  <SelectBox
                    checked={allChosen}
                    label={`Chọn cả ${rows.length} đơn đang hiện`}
                    onPress={() => setSelected(allChosen ? [] : rows.map((o) => o.id))}
                  />
                </View>
              ) : null}
            </View>
          </>
        }
        emptyIcon="clipboard-outline"
        emptyTitle={q ? 'Không có đơn khớp mã này' : 'Chưa có đơn nào ở mục này'}
        emptyText="Đơn mới sẽ hiện ở tab Chờ xác nhận khi người mua đã thanh toán hoặc chọn COD."
        renderItem={(item) => (
          <OrderCard
            order={item}
            picked={picking && item.status === 'TO_CONFIRM' ? chosen.includes(item.id) : undefined}
            onPick={() => toggle(item.id)}
          />
        )}
      />
      <OrdersBulkBar ids={chosen} onClear={() => setSelected([])} />
      <ExportOrdersSheet visible={exporting} onClose={() => setExporting(false)} />
    </View>
  );
}

function OrderCard({
  order,
  picked,
  onPick,
}: {
  order: SellerOrder;
  /** Đang chọn nhiều: true/false; không chọn: undefined */
  picked?: boolean;
  onPick: () => void;
}) {
  const first = order.items[0];
  const more = order.items.length - 1;
  // Hạn đang đếm: xác nhận (Chờ xác nhận) hoặc bàn giao cho GHN (Chờ lấy hàng)
  const deadline =
    order.status === 'TO_CONFIRM'
      ? order.confirmBefore
      : order.status === 'CONFIRMED'
        ? order.handoverBefore
        : null;
  const hoursLeft = deadline ? (new Date(deadline).getTime() - Date.now()) / 3_600_000 : null;
  const action = NEXT_ACTION[order.status];
  return (
    <Card onPress={() => router.push(`/seller/orders/${order.id}`)} style={{ gap: 10 }}>
      {picked !== undefined ? (
        <SelectBox checked={picked} label={picked ? 'Đã chọn' : 'Chọn'} onPress={onPick} />
      ) : null}
      <Row between wrap gap={6}>
        <T variant="caption" style={{ flex: 1 }} numberOfLines={1}>
          <T variant="caption" bold color={colors.text}>
            {order.code}
          </T>{' '}
          · {order.buyerName} · {formatDateTime(order.createdAt)}
        </T>
        {order.paymentMethod === 'COD' ? <Badge label="COD" tone="warning" /> : null}
      </Row>
      {deadline && hoursLeft !== null ? (
        <Row gap={4}>
          <Ionicons
            name="time-outline"
            size={14}
            color={hoursLeft < 6 ? colors.danger : colors.muted}
          />
          <T
            variant="caption"
            bold={hoursLeft < 6}
            color={hoursLeft < 6 ? colors.danger : undefined}
          >
            Còn {hoursLeft <= 0 ? '0 giờ' : timeLeft(deadline)}
          </T>
        </Row>
      ) : null}
      <Row gap={10}>
        <ProductThumb url={first?.image ?? null} size={60} />
        <View style={{ flex: 1 }}>
          <T numberOfLines={2}>{first?.productName}</T>
          <T variant="caption">
            {first?.variantName ? `${first.variantName} · ` : ''}Số lượng: {first?.quantity}
            {more > 0 ? ` · và ${more} sản phẩm khác` : ''}
          </T>
        </View>
      </Row>
      <Row between>
        <T variant="caption">Tiền hàng</T>
        <T>{formatMoney(order.subtotal - order.shopDiscount)}</T>
      </Row>
      <Row between>
        <T variant="caption">Dự kiến nhận</T>
        <T bold color={colors.primary}>
          {order.sellerAmount !== null ? formatMoney(order.sellerAmount) : '—'}
        </T>
      </Row>
      <Row between wrap gap={6}>
        <Row gap={6} wrap>
          <ShopOrderStatusBadge status={order.status} paid={order.paymentStatus !== 'UNPAID'} />
          <RefundBadge status={order.refundStatus} />
        </Row>
        <Row gap={2}>
          <T bold={!!action} color={action ? colors.primary : colors.muted}>
            {action ?? 'Xem chi tiết'}
          </T>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={action ? colors.primary : colors.muted}
          />
        </Row>
      </Row>
    </Card>
  );
}
