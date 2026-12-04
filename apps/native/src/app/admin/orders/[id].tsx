import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Divider,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
  MoneyRow,
} from '@/components/ui';
import { ReturnStatusBadge } from '@/features/account/after-sales';
import { CANCEL_ACTOR } from '@/lib/order-labels';
import {
  OrderItemRow,
  OrderTimeline,
  RefundBadge,
  ShopOrderStatusBadge,
} from '@/features/account/orders';
import { ShipmentPanel } from '@/features/account/shipment';
import { REFUND_STATUS } from '@/features/admin/finance';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { AdminOrderPayments, Order, ShopOrder } from '@/lib/order-types';
import { colors, radius } from '@/theme';

const PAYMENT_STATUS = {
  PENDING: 'Đang chờ',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
  UNKNOWN: 'Chưa rõ',
} as const;

/** Trạng thái admin còn hủy được (trước khi GHN lấy hàng) */
const ADMIN_CANCELLABLE: ShopOrder['status'][] = [
  'PENDING',
  'TO_CONFIRM',
  'CONFIRMED',
  'CANCEL_REQUESTED',
];

/** Chi tiết đơn cho admin: đơn con, lịch sử, thanh toán và hoàn tiền (payment-service) */
export default function AdminOrderDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const detailKey = ['admin', 'orders', 'detail', id];
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: () => api<Order>(`${API.market}/admin/orders/${id}`),
  });
  const payments = useQuery({
    queryKey: ['admin', 'orders', 'payments', id],
    queryFn: () => api<AdminOrderPayments>(`${API.payment}/admin/orders/${id}/payments`),
    retry: false,
  });
  const [target, setTarget] = useState<ShopOrder | null>(null);
  const cancelReasons = useReasonLabels('ADMIN_CANCEL');
  const [incidentTarget, setIncidentTarget] = useState<ShopOrder | null>(null);
  const [showHistory, setShowHistory] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  async function act(kind: 'incident' | 'cancel', so: ShopOrder, text: string) {
    setBusy(true);
    try {
      const o = await api<Order>(`${API.market}/admin/orders/${id}/shop-orders/${so.id}/${kind}`, {
        method: 'POST',
        body: kind === 'incident' ? { note: text } : { reason: text },
      });
      qc.setQueryData(detailKey, o);
      void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      if (kind === 'incident') {
        void payments.refetch();
        notify('Đã xác nhận sự cố. Người mua được hoàn tiền, seller được đền vào ví.');
        setIncidentTarget(null);
      } else {
        notify('Đã hủy.');
        setTarget(null);
      }
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen options={{ title: detail.data ? `Đơn ${detail.data.code}` : 'Đơn hàng' }} />
      <QueryView query={detail}>
        {(o) => {
          const paid = o.paymentStatus !== 'UNPAID';
          return (
            <Screen
              onRefresh={() => {
                void detail.refetch();
                void payments.refetch();
              }}
              refreshing={detail.isRefetching}
            >
              <T variant="caption">
                {o.buyer?.name} ({o.buyer?.email}) · {formatDateTime(o.createdAt)}
              </T>
              {o.paymentStatus === 'COD' ? (
                <Badge label="Thanh toán khi nhận hàng (COD)" tone="info" />
              ) : (
                <Badge
                  label={paid ? 'Đã thanh toán' : 'Chưa thanh toán'}
                  tone={paid ? 'success' : 'warning'}
                />
              )}

              {o.shopOrders.map((so) => (
                <Card key={so.id} style={{ gap: 8 }}>
                  <Row between wrap>
                    <View style={{ flex: 1 }}>
                      <T bold>{so.shop.name}</T>
                      <T variant="caption">{so.code}</T>
                    </View>
                    <RefundBadge status={so.refundStatus} />
                    <ShopOrderStatusBadge status={so.status} paid={paid} />
                  </Row>
                  {so.items.map((it) => (
                    <OrderItemRow key={it.id} item={it} />
                  ))}
                  {so.status === 'CANCELLED' ? (
                    <T variant="caption" color={colors.danger}>
                      Hủy bởi {CANCEL_ACTOR[so.cancelledBy ?? 'SYSTEM']}: {so.cancelReason}
                    </T>
                  ) : null}
                  {so.status === 'INCIDENT' ? (
                    <View
                      style={{
                        backgroundColor: colors.warningSoft,
                        padding: 10,
                        borderRadius: radius.sm,
                        gap: 8,
                      }}
                    >
                      <T variant="caption">
                        GHN báo kiện hàng thất lạc / hư hỏng. Xác minh với GHN rồi xác nhận: người
                        mua trả trước được hoàn tiền, seller được đền tiền hàng.
                      </T>
                      <Button title="Xác nhận sự cố" small onPress={() => setIncidentTarget(so)} />
                    </View>
                  ) : null}
                  {so.status === 'INCIDENT_RESOLVED' && so.incidentNote ? (
                    <T variant="caption">Đã xác nhận sự cố: {so.incidentNote}</T>
                  ) : null}
                  {so.shipment ? <ShipmentPanel shipment={so.shipment} forSeller /> : null}
                  {so.returnRequest ? (
                    <Pressable
                      onPress={() => router.push(`/admin/returns/${so.returnRequest!.id}`)}
                      style={{
                        backgroundColor: colors.infoSoft,
                        padding: 10,
                        borderRadius: radius.sm,
                        gap: 4,
                      }}
                    >
                      <T variant="caption">
                        Yêu cầu trả hàng {so.returnRequest.code} · hoàn tối đa{' '}
                        {formatMoney(so.returnRequest.refundAmount)}
                      </T>
                      <ReturnStatusBadge status={so.returnRequest.status} />
                    </Pressable>
                  ) : null}
                  {so.history ? (
                    <>
                      <Button
                        title={showHistory[so.id] ? 'Ẩn lịch sử' : 'Lịch sử'}
                        variant="ghost"
                        small
                        onPress={() => setShowHistory((s) => ({ ...s, [so.id]: !s[so.id] }))}
                      />
                      {showHistory[so.id] ? (
                        <OrderTimeline history={so.history} paid={paid} />
                      ) : null}
                    </>
                  ) : null}
                  {ADMIN_CANCELLABLE.includes(so.status) ? (
                    <Button
                      title={paid ? 'Hủy đơn con' : 'Hủy cả đơn'}
                      variant="outline"
                      small
                      onPress={() => setTarget(so)}
                    />
                  ) : null}
                </Card>
              ))}

              <Section title="Người nhận">
                <T>
                  {o.receiver.name} · {o.receiver.phone}
                </T>
                <T variant="caption">{o.receiver.address}</T>
              </Section>

              <Section title="Thanh toán">
                <MoneyRow label="Tiền hàng" value={o.subtotal} />
                <MoneyRow label="Phí vận chuyển" value={o.shippingFee} />
                <MoneyRow label="Voucher shop" value={o.shopDiscount} minus />
                <MoneyRow
                  label="Voucher sàn"
                  hint={o.platformVoucherCode ?? undefined}
                  value={o.platformDiscount}
                  minus
                />
                <Divider />
                <MoneyRow label="Tổng" value={o.total} strong />
              </Section>

              <Section title="Thanh toán và hoàn tiền">
                {payments.isPending ? (
                  <T muted>Đang tải…</T>
                ) : payments.isError ? (
                  <T muted>Chưa xem được dữ liệu thanh toán.</T>
                ) : (
                  <View style={{ gap: 8 }}>
                    {payments.data.payments.length === 0 ? <T muted>Chưa có giao dịch.</T> : null}
                    {payments.data.payments.map((p) => (
                      <View key={p.id} style={{ gap: 2 }}>
                        <Row between>
                          <T bold>
                            Lần {p.attempt} · {p.gateway === 'MOCK' ? 'MÔ PHỎNG' : 'VNPay'}
                          </T>
                          <T>{PAYMENT_STATUS[p.status]}</T>
                        </Row>
                        <T variant="caption">
                          {p.ref} · {formatMoney(p.amount)}
                          {p.transactionNo ? ` · GD ${p.transactionNo}` : ''}
                          {p.status === 'SUCCEEDED' && !p.applied
                            ? ' · trả muộn/trùng, đã tạo khoản hoàn'
                            : ''}
                        </T>
                      </View>
                    ))}
                    {payments.data.earnings.length > 0 ? (
                      <>
                        <T variant="label">Phân bổ từng đơn con</T>
                        {payments.data.earnings.map((e) => (
                          <View key={e.shopOrderId}>
                            <T bold>{e.shopOrderCode}</T>
                            <T variant="caption">
                              buyer {formatMoney(e.buyerPaid)} · phí sàn{' '}
                              {formatMoney(e.platformFee)} · shop {formatMoney(e.sellerAmount)}
                            </T>
                          </View>
                        ))}
                      </>
                    ) : null}
                    {payments.data.refunds.map((r) => (
                      <Row key={r.id} between>
                        <T variant="caption">Hoàn {formatMoney(r.amount)}</T>
                        <T variant="caption">{REFUND_STATUS[r.status].label}</T>
                      </Row>
                    ))}
                  </View>
                )}
              </Section>

              <ReasonSheet
                visible={!!target}
                title={paid ? `Hủy đơn con ${target?.code ?? ''}?` : 'Hủy cả đơn?'}
                description={
                  o.paymentStatus === 'COD'
                    ? 'Đơn con bị hủy, vận đơn GHN (nếu có) được hủy, hàng cộng lại kho. Thao tác được ghi nhật ký.'
                    : paid
                      ? 'Người mua được hoàn tiền của đơn con này. Thao tác được ghi nhật ký.'
                      : 'Đơn chưa thanh toán nên hủy cả đơn tổng. Thao tác được ghi nhật ký.'
                }
                reasons={cancelReasons}
                okText="Hủy đơn"
                danger
                loading={busy}
                onSubmit={(r) => target && void act('cancel', target, r)}
                onClose={() => setTarget(null)}
              />
              <ReasonSheet
                visible={!!incidentTarget}
                title={`Xác nhận sự cố đơn ${incidentTarget?.code ?? ''}?`}
                description="Ghi rõ kết quả xác minh với GHN. Tiền tự xử lý theo quy định; thao tác được ghi nhật ký."
                required
                quick={['GHN xác nhận thất lạc hàng', 'GHN xác nhận hàng bị hư hỏng']}
                okText="Xác nhận sự cố"
                loading={busy}
                onSubmit={(n) => incidentTarget && void act('incident', incidentTarget, n)}
                onClose={() => setIncidentTarget(null)}
              />
            </Screen>
          );
        }}
      </QueryView>
    </RequirePermission>
  );
}
