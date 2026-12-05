import { REORDERABLE, ReorderButton } from '@/features/account/reorder';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Divider,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
  type IconName,
  MoneyRow,
} from '@/components/ui';
import { ReturnStatusBadge } from '@/features/account/after-sales';
import { ReasonSheet } from '@/components/reason-sheet';
import { SHIPPING_SOURCE, CANCEL_ACTOR } from '@/lib/order-labels';
import { useCountdown } from '@/hooks/use-countdown';
import {
  ConfirmSheet,
  OrderItemRow,
  OrderProgress,
  OrderTimeline,
  RefundBadge,
  ShopOrderStatusBadge,
} from '@/features/account/orders';
import { openPayment, startPayment } from '@/features/shopping/payment';
import { useApprovalConfig } from '@/hooks/use-public-config';
import { useReasonLabels } from '@/hooks/use-reasons';
import { CopyCode, PAYMENT_METHOD, ShipmentPanel } from '@/features/account/shipment';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { Order, ShopOrder } from '@/lib/order-types';
import { colors, radius } from '@/theme';
import { ORDERS_KEY } from '@/features/account/keys';

/**
 * Đơn mua › Chi tiết (ORD-02, ORD-05, SHIP-03): thanh toán, hủy đơn, xin hủy, theo dõi vận chuyển,
 * "Đã nhận hàng", trả hàng, lịch sử từng đơn con.
 */
export default function OrderDetailScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Chi tiết đơn hàng' }} />
      <OrderDetail />
    </RequireAuth>
  );
}

function OrderDetail() {
  const { id: orderId } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = [...ORDERS_KEY, 'detail', orderId];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<Order>(`${API.market}/orders/${orderId}`),
    // Đang hoàn tiền: tải lại để thấy trạng thái mới
    refetchInterval: (q) =>
      q.state.data?.shopOrders.some((s) => s.refundStatus === 'PROCESSING') ? 5000 : false,
  });
  const [cancelTarget, setCancelTarget] = useState<'ORDER' | ShopOrder | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<ShopOrder | null>(null);
  const [paying, setPaying] = useState(false);
  const cancelReasons = useReasonLabels('BUYER_CANCEL');

  // Quay lại màn này (ví dụ sau khi thanh toán xong trong trình duyệt): tải lại
  const refetchDetail = detail.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchDetail();
    }, [refetchDetail]),
  );

  const received = useMutation({
    mutationFn: (so: ShopOrder) =>
      api<Order>(`${API.market}/orders/${orderId}/shop-orders/${so.id}/received`, {
        method: 'POST',
      }),
    onSuccess: (o) => {
      qc.setQueryData(key, o);
      void qc.invalidateQueries({ queryKey: [...ORDERS_KEY, 'list'] });
      notify('Cảm ơn bạn! Đơn hàng đã hoàn tất.');
    },
    onError: (e) => {
      notify(e.message);
      void detail.refetch();
    },
  });

  const cancel = useMutation({
    mutationFn: ({ target, reason }: { target: 'ORDER' | ShopOrder; reason: string }) =>
      api<Order>(
        target === 'ORDER'
          ? `${API.market}/orders/${orderId}/cancel`
          : `${API.market}/orders/${orderId}/shop-orders/${target.id}/cancel`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: (o, { target }) => {
      qc.setQueryData(key, o);
      void qc.invalidateQueries({ queryKey: [...ORDERS_KEY, 'list'] });
      notify(
        target !== 'ORDER' && target.cancelAction === 'REQUEST'
          ? 'Đã gửi yêu cầu hủy, chờ shop trả lời.'
          : 'Đã hủy đơn.',
      );
    },
    onError: (e) => notify(e.message),
  });

  const pay = async () => {
    setPaying(true);
    try {
      const link = await startPayment(orderId);
      openPayment(link, orderId);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Chưa mở được trang thanh toán.');
    } finally {
      setPaying(false);
      void detail.refetch();
      void qc.invalidateQueries({ queryKey: [...ORDERS_KEY, 'list'] });
    }
  };

  if (detail.isPending) return <Loading />;
  if (detail.isError || !detail.data)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const o = detail.data;
  // COD: không có bước trả trước, đơn chờ duyệt hiện "Chờ duyệt đơn" như đơn đã trả
  const paid = o.paymentStatus !== 'UNPAID';

  return (
    <Screen onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Row between>
        <Row gap={4}>
          <T muted>Mã đơn</T>
          <CopyCode code={o.code} />
        </Row>
        <T variant="caption">{formatDateTime(o.createdAt)}</T>
      </Row>

      <StatusPanel
        order={o}
        paying={paying}
        onPay={pay}
        onCancel={() => setCancelTarget('ORDER')}
      />

      <Section title="Địa chỉ nhận hàng">
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="location-outline" size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <T bold>
              {o.receiver.name} <T muted>| {o.receiver.phone}</T>
            </T>
            <T muted>{o.receiver.address}</T>
          </View>
        </Row>
      </Section>

      {o.shopOrders.map((so) => (
        <ShopOrderCard
          key={so.id}
          order={o}
          so={so}
          paid={paid}
          cod={o.paymentMethod === 'COD'}
          onCancel={() => setCancelTarget(so)}
          onReceived={() => setReceiveTarget(so)}
        />
      ))}

      <Section title="Chi tiết thanh toán">
        <MoneyRow label="Tổng tiền hàng" value={o.subtotal} />
        <MoneyRow label="Phí vận chuyển" value={o.shippingFee} />
        {o.shopDiscount > 0 ? (
          <MoneyRow label="Voucher của shop" value={o.shopDiscount} discount />
        ) : null}
        {o.platformDiscount > 0 ? (
          <MoneyRow
            label="Voucher của sàn"
            hint={o.platformVoucherCode ?? undefined}
            value={o.platformDiscount}
            discount
          />
        ) : null}
        {o.shopShippingDiscount > 0 ? (
          <MoneyRow label="Shop miễn phí vận chuyển" value={o.shopShippingDiscount} discount />
        ) : null}
        {o.shippingDiscount > 0 ? (
          <MoneyRow
            label="Giảm phí vận chuyển"
            hint={o.shippingVoucherCode ?? undefined}
            value={o.shippingDiscount}
            discount
          />
        ) : null}
        <Divider />
        <MoneyRow label="Thành tiền" value={o.total} total />
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons
            name={o.paymentMethod === 'COD' ? 'cash-outline' : 'card-outline'}
            size={16}
            color={colors.muted}
          />
          <View style={{ flex: 1 }}>
            <T muted>Phương thức: {PAYMENT_METHOD[o.paymentMethod]}</T>
            {o.paidAt ? <T variant="caption">Đã trả lúc {formatDateTime(o.paidAt)}</T> : null}
          </View>
        </Row>
      </Section>

      <ConfirmSheet
        visible={receiveTarget !== null}
        onClose={() => setReceiveTarget(null)}
        title="Bạn đã nhận được hàng?"
        description={`Xác nhận đã nhận đủ hàng của ${receiveTarget?.shop.name ?? ''} và hàng không có vấn đề. Sau khi xác nhận, đơn hoàn tất, shop nhận được tiền và bạn không gửi yêu cầu trả hàng được nữa.`}
        confirmLabel="Đã nhận hàng"
        onConfirm={() => received.mutateAsync(receiveTarget!)}
      />
      <ReasonSheet
        visible={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={
          cancelTarget === 'ORDER'
            ? 'Hủy đơn hàng?'
            : cancelTarget?.cancelAction === 'REQUEST'
              ? `Gửi yêu cầu hủy đơn của ${cancelTarget.shop.name}?`
              : `Hủy đơn của ${cancelTarget?.shop.name ?? ''}?`
        }
        description={
          cancelTarget === 'ORDER'
            ? 'Cả đơn (mọi shop) sẽ bị hủy, voucher được trả lại.'
            : cancelTarget?.cancelAction === 'REQUEST'
              ? 'Shop đã xác nhận đơn nên cần shop đồng ý. Mỗi đơn chỉ gửi yêu cầu hủy một lần.'
              : o.paymentMethod === 'COD'
                ? 'Đơn của các shop khác không bị ảnh hưởng.'
                : `Sàn sẽ hoàn ${formatMoney(cancelTarget?.total ?? 0)} về tài khoản thanh toán của bạn. Đơn của các shop khác không bị ảnh hưởng.`
        }
        reasons={cancelReasons}
        danger
        okText={
          cancelTarget !== 'ORDER' && cancelTarget?.cancelAction === 'REQUEST'
            ? 'Gửi yêu cầu'
            : 'Hủy đơn'
        }
        onSubmit={(reason) => cancel.mutateAsync({ target: cancelTarget!, reason })}
      />
    </Screen>
  );
}

function Panel({
  tone,
  icon,
  title,
  action,
  children,
}: {
  tone: 'pending' | 'success' | 'neutral' | 'info';
  icon: IconName;
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const c = {
    pending: colors.warning,
    success: colors.success,
    neutral: colors.muted,
    info: colors.info,
  }[tone];
  const bg = {
    pending: colors.warningSoft,
    success: colors.successSoft,
    neutral: colors.neutralSoft,
    info: colors.infoSoft,
  }[tone];
  return (
    <Section>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: radius.round,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={22} color={c} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="subtitle">{title}</T>
          {children ? <T muted>{children}</T> : null}
        </View>
      </Row>
      {action}
    </Section>
  );
}

function StatusPanel({
  order,
  paying,
  onPay,
  onCancel,
}: {
  order: Order;
  paying: boolean;
  onPay: () => void;
  onCancel: () => void;
}) {
  const left = useCountdown(order.canPay ? order.payBefore : null);
  const checkHours = useApprovalConfig()?.settings.review_timeout_hours;
  if (order.status === 'CANCELLED') {
    return (
      <Panel tone="neutral" icon="close-circle-outline" title="Đơn đã hủy">
        {order.shopOrders[0]?.cancelReason}
      </Panel>
    );
  }
  if (order.canPay) {
    return (
      <Panel
        tone="pending"
        icon="time-outline"
        title="Chờ thanh toán"
        action={
          <Row>
            {order.canCancel ? (
              <Button title="Hủy đơn" variant="secondary" onPress={onCancel} />
            ) : null}
            <Button
              title={`Thanh toán ${formatMoney(order.total)}`}
              flex
              loading={paying}
              onPress={onPay}
            />
          </Row>
        }
      >
        Hoàn tất thanh toán trong {left ?? '00:00'}, quá hạn đơn sẽ tự hủy.
      </Panel>
    );
  }
  if (order.paymentStatus === 'UNPAID') {
    return (
      <Panel tone="pending" icon="time-outline" title="Đang chờ kết quả thanh toán">
        Hệ thống đang xác nhận với cổng thanh toán. Nếu không có tiền, đơn sẽ tự hủy.
      </Panel>
    );
  }
  const cod = order.paymentMethod === 'COD';
  if (order.checkStatus === 'PENDING') {
    return (
      <Panel
        tone="info"
        icon="shield-checkmark-outline"
        title={
          cod
            ? 'Đặt hàng thành công, đơn đang được sàn kiểm tra'
            : 'Đã thanh toán, đơn đang được sàn kiểm tra'
        }
      >
        Đơn cần sàn xem kỹ (ví dụ đơn giá trị lớn) trước khi shop xử lý
        {checkHours === undefined ? '' : `, tối đa ${checkHours} giờ`}.
        {cod
          ? ' Không qua kiểm tra thì đơn bị hủy.'
          : ' Không qua kiểm tra thì đơn bị hủy và bạn được hoàn tiền.'}
      </Panel>
    );
  }
  if (order.status === 'COMPLETED')
    return <Panel tone="success" icon="checkmark-circle-outline" title="Đơn hàng đã hoàn tất" />;
  if (order.status === 'PARTIALLY_COMPLETED') {
    return (
      <Panel tone="neutral" icon="cube-outline" title="Đơn đã xử lý xong">
        Một phần đơn đã giao thành công, phần còn lại không giao được hoặc đã hủy. Xem chi tiết từng
        shop bên dưới.
      </Panel>
    );
  }
  if (cod) {
    return (
      <Panel tone="info" icon="cash-outline" title="Thanh toán khi nhận hàng">
        Chuẩn bị tiền mặt để trả cho nhân viên giao hàng của từng shop (số tiền ghi ở mỗi kiện bên
        dưới).
      </Panel>
    );
  }
  return <Panel tone="success" icon="shield-checkmark-outline" title="Đã thanh toán" />;
}

/** Trạng thái đã qua bước shop xác nhận: có vận đơn để theo dõi */
const SHIPPED: ShopOrder['status'][] = [
  'CONFIRMED',
  'CANCEL_REQUESTED',
  'SHIPPING',
  'DELIVERED',
  'COMPLETED',
  'RETURNING',
  'RETURNED',
  'FAILED',
  'INCIDENT',
  'INCIDENT_RESOLVED',
];

function Note({ tone, children }: { tone: 'info' | 'warn' | 'muted'; children: ReactNode }) {
  const bg = { info: colors.primarySoft, warn: colors.warningSoft, muted: colors.neutralSoft }[
    tone
  ];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, padding: 10 }}>
      <T color={tone === 'warn' ? colors.warning : colors.text}>{children}</T>
    </View>
  );
}

/** Câu giải thích theo trạng thái giao hàng của đơn con */
function DeliveryNote({ so, cod }: { so: ShopOrder; cod: boolean }) {
  switch (so.status) {
    case 'DELIVERED':
      if (so.returnRequest) return null;
      return (
        <Note tone="info">
          Đã giao lúc {formatDateTime(so.deliveredAt)}. Kiểm tra hàng rồi bấm "Đã nhận hàng"; hàng
          lỗi hoặc giao sai thì bấm "Trả hàng/Hoàn tiền" trước {formatDateTime(so.completeBefore)}{' '}
          (lúc này đơn tự hoàn tất).
        </Note>
      );
    case 'RETURNING':
    case 'RETURNED':
    case 'FAILED':
      return (
        <Note tone="warn">
          {cod
            ? 'Giao hàng không thành công, kiện hàng được hoàn về shop. Bạn không phải trả tiền.'
            : 'Giao hàng không thành công, kiện hàng được hoàn về shop. Sàn hoàn lại tiền hàng cho bạn (phí vận chuyển không được hoàn).'}
        </Note>
      );
    case 'INCIDENT':
      return (
        <Note tone="warn">
          Đơn vị vận chuyển báo kiện hàng gặp sự cố. Sàn đang xác minh và sẽ báo bạn.
        </Note>
      );
    case 'INCIDENT_RESOLVED':
      return (
        <Note tone="muted">
          Sàn đã xác nhận sự cố vận chuyển{so.incidentNote ? `: ${so.incidentNote}` : ''}.
          {cod ? ' Bạn không phải trả tiền.' : ' Bạn được hoàn đủ số tiền đã trả.'}
        </Note>
      );
    default:
      return null;
  }
}

function ShopOrderCard({
  order,
  so,
  paid,
  cod,
  onCancel,
  onReceived,
}: {
  order: Order;
  so: ShopOrder;
  paid: boolean;
  cod: boolean;
  onCancel: () => void;
  onReceived: () => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  return (
    <Section>
      <Row between>
        <Pressable
          onPress={() => router.push(`/shop/${so.shop.id}`)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}
        >
          <Img uri={so.shop.logoUrl} size={24} rounded />
          <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
            {so.shop.name}
          </T>
          <Ionicons name="chevron-forward" size={14} color={colors.faint} />
        </Pressable>
        <Row gap={4}>
          <RefundBadge status={so.refundStatus} />
          <ShopOrderStatusBadge status={so.status} paid={paid} />
        </Row>
      </Row>
      <T variant="caption">Mã đơn shop: {so.code}</T>

      <OrderProgress
        status={so.status}
        cod={cod}
        paid={paid}
        at={{
          placed: order.createdAt,
          paid: order.paidAt,
          confirmed: so.confirmedAt,
          shipped: so.history?.find((h) => h.toStatus === 'SHIPPING')?.createdAt ?? null,
          delivered: so.deliveredAt,
          completed: so.completedAt,
        }}
      />

      {so.items.map((it) => (
        <OrderItemRow key={it.id} item={it} />
      ))}

      {so.status === 'CANCELLED' ? (
        <Note tone="muted">
          Hủy bởi {CANCEL_ACTOR[so.cancelledBy ?? 'SYSTEM']}: {so.cancelReason}
        </Note>
      ) : null}
      {so.status === 'CANCEL_REQUESTED' ? (
        <Note tone="warn">Đã gửi yêu cầu hủy ({so.cancelRequestReason}), chờ shop trả lời.</Note>
      ) : null}
      {so.status === 'TO_CONFIRM' && so.confirmBefore ? (
        <Note tone="info">
          Shop cần xác nhận trước {formatDateTime(so.confirmBefore)}, quá hạn đơn tự hủy
          {cod ? '.' : ' và hoàn tiền.'}
        </Note>
      ) : null}
      <DeliveryNote so={so} cod={cod} />
      {so.returnRequest ? (
        <Pressable
          onPress={() => router.push(`/account/returns/${so.returnRequest!.id}`)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: colors.subtle,
            borderRadius: radius.sm,
            padding: 10,
          }}
        >
          <Ionicons name="return-down-back-outline" size={18} color={colors.primary} />
          <T style={{ flex: 1 }}>
            Yêu cầu trả hàng {so.returnRequest.code} ·{' '}
            {so.returnRequest.decidedRefund !== null
              ? `hoàn ${formatMoney(so.returnRequest.decidedRefund)}`
              : `hoàn tối đa ${formatMoney(so.returnRequest.refundAmount)}`}
          </T>
          <ReturnStatusBadge status={so.returnRequest.status} />
        </Pressable>
      ) : null}
      {so.shipment && SHIPPED.includes(so.status) ? <ShipmentPanel shipment={so.shipment} /> : null}

      <Divider />
      <View style={{ gap: 4 }}>
        <Row between>
          <T variant="caption">
            Vận chuyển {formatMoney(so.shippingFee)}
            {so.shippingFeeSource !== 'GHN' ? ` (${SHIPPING_SOURCE[so.shippingFeeSource]})` : ''}
          </T>
        </Row>
        {so.shopVoucherCode ? (
          <T variant="caption">
            Voucher {so.shopVoucherCode}: -{formatMoney(so.shopDiscount)}
          </T>
        ) : null}
        <Row between>
          <T muted>{cod && so.codAmount > 0 ? 'Trả khi nhận hàng' : 'Thành tiền'}</T>
          <T bold color={colors.primary}>
            {formatMoney(cod && so.codAmount > 0 ? so.codAmount : so.total)}
          </T>
        </Row>
      </View>

      <Row wrap gap={6}>
        {so.history && so.history.length > 0 ? (
          <Button
            title={showHistory ? 'Ẩn lịch sử đơn' : 'Lịch sử đơn'}
            variant="ghost"
            small
            icon={showHistory ? 'chevron-up' : 'chevron-down'}
            onPress={() => setShowHistory((v) => !v)}
          />
        ) : null}
        <Button
          title="Chat với shop"
          variant="secondary"
          small
          icon="chatbubble-ellipses-outline"
          onPress={() =>
            router.push({
              pathname: '/chat/shop/[shopId]',
              params: { shopId: so.shop.id, shopOrderId: so.id, code: so.code },
            })
          }
        />
        {so.cancelAction ? (
          <Button
            title={so.cancelAction === 'REQUEST' ? 'Yêu cầu hủy' : 'Hủy đơn của shop này'}
            variant="secondary"
            small
            onPress={onCancel}
          />
        ) : null}
        {so.canRequestReturn ? (
          <Button
            title="Trả hàng/Hoàn tiền"
            variant="secondary"
            small
            onPress={() => router.push(`/account/orders/${order.id}/return/${so.id}`)}
          />
        ) : null}
        {so.status === 'COMPLETED' ? (
          <Button
            title="Đánh giá"
            variant="outline"
            small
            icon="star-outline"
            onPress={() => router.push('/account/reviews')}
          />
        ) : null}
        {so.canConfirmReceived ? <Button title="Đã nhận hàng" small onPress={onReceived} /> : null}
        {REORDERABLE.includes(so.status) ? <ReorderButton shopOrderId={so.id} /> : null}
      </Row>

      {showHistory && so.history ? <OrderTimeline history={so.history} paid={paid} /> : null}
    </Section>
  );
}
