import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Divider,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
  MoneyRow,
} from '@/components/ui';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { SHIPPING_SOURCE, CANCEL_ACTOR } from '@/lib/order-labels';
import { ActionBanner, CheckRow, ConfirmSheet, ProductThumb } from '@/features/seller/ui';
import {
  ghnStatusLabel,
  RefundBadge,
  ReturnStatusBadge,
  SHIPMENT_STATUS,
  ShopOrderStatusBadge,
  shopOrderStatusLabel,
} from '@/features/seller/labels';
import { SELLER_ORDERS_KEY } from '@/features/seller/queries';
import { API, api } from '@/lib/api';
import { errorMessage } from '@/lib/query';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { SellerOrder } from '@/lib/order-types';
import { colors, radius } from '@/theme';

type Dialog = null | 'CANCEL' | 'DECLINE' | 'CONFIRM' | 'RETURN';

/**
 * Kênh người bán › Chi tiết đơn (ORD-03, ORD-05, SHIP-02..04): xác nhận và giao cho GHN, tạo lại vận đơn,
 * hủy, trả lời yêu cầu hủy, nhận kiện hoàn (chọn dòng nhập lại kho), theo dõi vận chuyển.
 */
export default function SellerOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const key = [...SELLER_ORDERS_KEY, 'detail', id];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<SellerOrder>(`${API.market}/shops/me/orders/${id}`),
    // Vận đơn đang tạo/đang kiểm tra với GHN: tải lại để thấy kết quả
    refetchInterval: (q) =>
      ['CREATING', 'UNKNOWN', 'CANCELLING'].includes(q.state.data?.shipment?.status ?? '')
        ? 5000
        : false,
  });
  const [dialog, setDialog] = useState<Dialog>(null);
  const cancelReasons = useReasonLabels('SELLER_CANCEL');
  const declineReasons = useReasonLabels('DECLINE_CANCEL');

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) =>
      api<SellerOrder>(`${API.market}/shops/me/orders/${id}/${path}`, { method: 'POST', body }),
    onSuccess: (o, { path }) => {
      queryClient.setQueryData(key, o);
      // Cả danh sách và số đếm "Việc cần làm" ở trang đầu Kênh người bán
      void queryClient.invalidateQueries({ queryKey: SELLER_ORDERS_KEY });
      const shipmentFailed =
        o.shipment?.status === 'CREATE_FAILED' || o.shipment?.status === 'UNKNOWN';
      if ((path === 'confirm' || path === 'shipment/retry') && shipmentFailed) {
        notify(
          o.shipment?.status === 'UNKNOWN'
            ? 'Đã xác nhận đơn. GHN chưa trả lời, hệ thống đang kiểm tra vận đơn.'
            : 'Đã xác nhận đơn nhưng GHN chưa nhận vận đơn. Bạn kiểm tra lỗi rồi tạo lại.',
        );
        return;
      }
      const cod = o.paymentMethod === 'COD';
      const messages: Record<string, string> = {
        confirm: 'Đã xác nhận đơn và tạo vận đơn GHN.',
        'shipment/retry': 'Đã tạo lại vận đơn GHN.',
        cancel: cod ? 'Đã hủy đơn.' : 'Đã hủy đơn, người mua sẽ được hoàn tiền.',
        'cancel-request/accept': cod
          ? 'Đã đồng ý hủy đơn.'
          : 'Đã đồng ý hủy, người mua sẽ được hoàn tiền.',
        'cancel-request/decline': 'Đã từ chối yêu cầu hủy.',
        'return-received': 'Đã xác nhận nhận hàng hoàn.',
      };
      notify(messages[path] ?? 'Đã cập nhật.');
    },
    onError: (e) => {
      notify(errorMessage(e));
      void detail.refetch();
    },
  });

  if (detail.isPending) {
    return (
      <>
        <Stack.Screen options={{ title: 'Chi tiết đơn' }} />
        <Loading />
      </>
    );
  }
  if (detail.isError) {
    return (
      <>
        <Stack.Screen options={{ title: 'Chi tiết đơn' }} />
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </>
    );
  }
  const o = detail.data;
  const paid = o.paymentStatus !== 'UNPAID';
  const cod = o.paymentMethod === 'COD';
  const busy = action.isPending;
  const run = (path: string, body?: object) => action.mutateAsync({ path, body });

  return (
    <Screen onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: `Đơn ${o.code}` }} />
      <View style={{ gap: 12 }}>
        <Row between wrap gap={6}>
          <T variant="caption" style={{ flex: 1 }}>
            Đặt lúc {formatDateTime(o.createdAt)} · thuộc đơn tổng {o.orderCode}
          </T>
          <Row gap={6}>
            {cod ? <Badge label="COD" tone="warning" /> : null}
            <ShopOrderStatusBadge status={o.status} paid={paid} />
          </Row>
        </Row>

        <ActionBar
          order={o}
          busy={busy}
          onConfirm={() => setDialog('CONFIRM')}
          onRetry={() => action.mutate({ path: 'shipment/retry' })}
          onCancel={() => setDialog('CANCEL')}
          onAccept={() => action.mutate({ path: 'cancel-request/accept' })}
          onDecline={() => setDialog('DECLINE')}
          onReturnReceived={() => setDialog('RETURN')}
        />

        {o.returnRequest ? (
          <Pressable
            onPress={() => router.push(`/seller/returns/${o.returnRequest!.id}`)}
            style={{
              backgroundColor: colors.warningSoft,
              borderRadius: radius.md,
              padding: 12,
              gap: 6,
            }}
          >
            <Row gap={8}>
              <Ionicons name="return-up-back" size={20} color={colors.primary} />
              <T style={{ flex: 1 }}>
                Người mua yêu cầu trả hàng <T bold>{o.returnRequest.code}</T> (hoàn tối đa{' '}
                {formatMoney(o.returnRequest.refundAmount)})
              </T>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Row>
            <ReturnStatusBadge status={o.returnRequest.status} />
          </Pressable>
        ) : null}

        <Section title={`Sản phẩm (${o.items.reduce((a, i) => a + i.quantity, 0)})`}>
          {o.items.map((it, i) => (
            <View key={it.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => router.push(`/product/${it.productId}`)}>
                <Row gap={10} style={{ paddingVertical: 8 }}>
                  <ProductThumb url={it.image} size={56} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={2}>{it.productName}</T>
                    {it.variantName ? <T variant="caption">{it.variantName}</T> : null}
                    <Row between>
                      <T variant="caption">x{it.quantity}</T>
                      <T>{formatMoney(it.price * it.quantity)}</T>
                    </Row>
                  </View>
                </Row>
              </Pressable>
            </View>
          ))}
        </Section>

        <Section title="Người nhận">
          <Row gap={8}>
            <Ionicons name="person-outline" size={18} color={colors.primary} />
            <T bold>
              {o.receiver.name} · {o.receiver.phone}
            </T>
          </Row>
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="location-outline" size={18} color={colors.primary} />
            <T muted style={{ flex: 1 }}>
              {o.receiver.address}
            </T>
          </Row>
        </Section>

        <Section title="Tiền của shop" right={<RefundBadge status={o.refundStatus} />}>
          <MoneyRow label="Tiền hàng" value={o.subtotal} />
          <MoneyRow
            label="Voucher của shop"
            hint={o.shopVoucherCode ?? undefined}
            value={o.shopDiscount}
            minus
          />
          <MoneyRow
            label="Phí sàn"
            hint={
              o.platformFeeRate !== null
                ? `${o.platformFeeRate / 100}% tiền hàng sau voucher shop`
                : 'Tính khi sàn ghi nhận đơn'
            }
            value={o.platformFee ?? 0}
            minus
          />
          <Divider />
          {o.sellerAmount !== null ? (
            <MoneyRow label="Dự kiến nhận" value={o.sellerAmount} strong />
          ) : (
            <T muted>Chưa thanh toán.</T>
          )}
          {cod && o.codAmount > 0 ? (
            <Row
              between
              style={{ backgroundColor: colors.warningSoft, padding: 8, borderRadius: radius.md }}
            >
              <T muted>GHN thu hộ người mua</T>
              <T bold color={colors.primary}>
                {formatMoney(o.codAmount)}
              </T>
            </Row>
          ) : null}
          <T variant="caption">
            Phí vận chuyển {formatMoney(o.shippingFee)} ({SHIPPING_SOURCE[o.shippingFeeSource]}) và
            voucher của sàn không tính vào tiền của shop. Tiền vào ngăn đang giữ khi{' '}
            {cod ? 'GHN giao xong' : 'người mua đã trả'}, sang khả dụng khi đơn hoàn tất
            {cod ? ' và sàn đã đối soát tiền COD với GHN' : ''}.
          </T>
          <Button
            small
            variant="outline"
            icon="wallet-outline"
            title="Xem ví của shop"
            onPress={() => router.push('/seller/finance')}
          />
        </Section>

        {o.shipment ? (
          <Section title="Vận chuyển">
            <Row between wrap gap={6}>
              <T>
                Mã vận đơn: <T bold>{o.shipment.ghnCode ?? '—'}</T>
              </T>
              <Badge
                label={SHIPMENT_STATUS[o.shipment.status].label}
                tone={SHIPMENT_STATUS[o.shipment.status].tone}
              />
            </Row>
            {o.shipment.simulated ? (
              <T variant="caption" color={colors.warning}>
                Vận đơn mô phỏng (chưa nối GHN thật).
              </T>
            ) : null}
            {o.shipment.fee !== null ? (
              <T variant="caption">Phí GHN: {formatMoney(o.shipment.fee)}</T>
            ) : null}
            {o.shipment.failedAttempts > 0 ? (
              <T variant="caption">Giao không thành công {o.shipment.failedAttempts} lần.</T>
            ) : null}
            {o.shipment.lastError ? (
              <T variant="caption" color={colors.danger}>
                {o.shipment.lastError}
              </T>
            ) : null}
            {o.shipment.tracking?.length ? (
              <View style={{ gap: 8, marginTop: 4 }}>
                {o.shipment.tracking.map((t, i) => (
                  <Row key={`${t.happenedAt}-${i}`} gap={10} style={{ alignItems: 'flex-start' }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: radius.round,
                        marginTop: 5,
                        backgroundColor: i === 0 ? colors.success : colors.faint,
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <T bold={i === 0}>{ghnStatusLabel(t.ghnStatus)}</T>
                      {t.note ? <T variant="caption">{t.note}</T> : null}
                      <T variant="caption">{formatDateTime(t.happenedAt)}</T>
                    </View>
                  </Row>
                ))}
              </View>
            ) : (
              <T variant="caption">Chưa có cập nhật từ GHN.</T>
            )}
          </Section>
        ) : null}

        {o.history?.length ? (
          <Section title="Lịch sử đơn">
            {o.history.map((h, i) => (
              <Row key={`${h.createdAt}-${i}`} gap={10} style={{ alignItems: 'flex-start' }}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: radius.round,
                    marginTop: 5,
                    backgroundColor: i === o.history!.length - 1 ? colors.primary : colors.faint,
                  }}
                />
                <View style={{ flex: 1 }}>
                  <T bold>{shopOrderStatusLabel(h.toStatus, paid)}</T>
                  <T variant="caption">
                    {formatDateTime(h.createdAt)} · {h.actorName ?? CANCEL_ACTOR[h.actorType]}
                  </T>
                  {h.note ? <T variant="caption">{h.note}</T> : null}
                </View>
              </Row>
            ))}
          </Section>
        ) : null}
      </View>

      <ConfirmSheet
        visible={dialog === 'CONFIRM'}
        onClose={() => setDialog(null)}
        title="Xác nhận và giao cho GHN?"
        description={`Hệ thống tạo vận đơn GHN ngay${cod ? ` (GHN thu hộ ${formatMoney(o.codAmount)} của người mua)` : ''}. Bạn đóng gói và chờ GHN đến lấy${o.handoverBefore ? ` trước ${formatDateTime(o.handoverBefore)}` : ''}; quá hạn đơn tự hủy.`}
        confirmLabel="Xác nhận và giao cho GHN"
        onConfirm={() => run('confirm')}
      />
      <ReturnReceivedSheet
        visible={dialog === 'RETURN'}
        onClose={() => setDialog(null)}
        order={o}
        onSubmit={(restockItemIds) => run('return-received', { restockItemIds })}
      />
      <ReasonSheet
        visible={dialog === 'CANCEL'}
        onClose={() => setDialog(null)}
        title="Hủy đơn này?"
        description={
          (cod ? '' : 'Người mua được hoàn đủ tiền của đơn này. ') +
          'Hàng được cộng lại vào tồn kho' +
          (o.shipment?.ghnCode ? ', vận đơn GHN được hủy.' : '.')
        }
        reasons={cancelReasons}
        reasonStyle="radio"
        danger
        okText="Hủy đơn"
        onSubmit={(reason) => run('cancel', { reason })}
      />
      <ReasonSheet
        visible={dialog === 'DECLINE'}
        onClose={() => setDialog(null)}
        title="Từ chối yêu cầu hủy?"
        description="Đơn quay lại Chờ lấy hàng. Người mua không gửi yêu cầu hủy lần nữa được."
        reasons={declineReasons}
        reasonStyle="radio"
        okText="Từ chối yêu cầu"
        onSubmit={(reason) => run('cancel-request/decline', { reason })}
      />
    </Screen>
  );
}

/** Dải trên cùng: trạng thái hiện tại và việc seller cần làm */
function ActionBar({
  order: o,
  busy,
  onConfirm,
  onRetry,
  onCancel,
  onAccept,
  onDecline,
  onReturnReceived,
}: {
  order: SellerOrder;
  busy: boolean;
  onConfirm: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onReturnReceived: () => void;
}) {
  const cod = o.paymentMethod === 'COD';
  const cancelBtn = (
    <Button variant="outline" title="Hủy đơn" disabled={busy} onPress={onCancel} flex />
  );

  switch (o.status) {
    case 'TO_CONFIRM':
      return (
        <ActionBanner
          tone="info"
          icon="time-outline"
          title={
            cod
              ? 'Người mua đặt hàng COD, chờ bạn xác nhận'
              : 'Người mua đã thanh toán, chờ bạn xác nhận'
          }
          text={
            (o.confirmBefore ? `Hạn xác nhận: ${formatDateTime(o.confirmBefore)}. ` : '') +
            (o.handoverBefore
              ? `Bàn giao cho GHN trước ${formatDateTime(o.handoverBefore)}. `
              : '') +
            'Quá hạn đơn tự hủy.'
          }
          actions={
            <>
              {cancelBtn}
              <Button
                flex
                icon="car-outline"
                title="Xác nhận và giao cho GHN"
                loading={busy}
                onPress={onConfirm}
              />
            </>
          }
        />
      );
    case 'CANCEL_REQUESTED':
      return (
        <ActionBanner
          tone="warn"
          icon="warning-outline"
          title="Người mua xin hủy đơn"
          text={`Lý do: ${o.cancelRequestReason ?? ''}. Nếu GHN lấy hàng trước khi bạn trả lời, yêu cầu hủy hết hiệu lực.`}
          actions={
            <>
              <Button flex variant="outline" title="Từ chối" disabled={busy} onPress={onDecline} />
              <Button flex title="Đồng ý hủy" loading={busy} onPress={onAccept} />
            </>
          }
        />
      );
    case 'CONFIRMED': {
      const s = o.shipment?.status;
      if (s === 'CREATE_FAILED') {
        return (
          <ActionBanner
            tone="danger"
            icon="warning-outline"
            title="GHN chưa nhận vận đơn"
            text={
              <View style={{ gap: 4 }}>
                <T muted>
                  {o.shipment?.lastError ?? 'GHN từ chối tạo vận đơn.'} Kiểm tra địa chỉ lấy hàng
                  trong Hồ sơ shop rồi tạo lại.
                </T>
                <Pressable onPress={() => router.push('/seller/shop-profile')}>
                  <T bold color={colors.primary}>
                    Mở Hồ sơ shop ›
                  </T>
                </Pressable>
              </View>
            }
            actions={
              <>
                {cancelBtn}
                <Button
                  flex
                  icon="refresh"
                  title="Tạo lại vận đơn"
                  loading={busy}
                  onPress={onRetry}
                />
              </>
            }
          />
        );
      }
      if (s === 'CREATING' || s === 'UNKNOWN') {
        return (
          <ActionBanner
            tone="warn"
            icon="time-outline"
            title="Đang tạo vận đơn với GHN"
            text="GHN chưa trả lời, hệ thống tự kiểm tra lại sau ít phút. Bạn không cần bấm lại."
            actions={cancelBtn}
          />
        );
      }
      return (
        <ActionBanner
          tone="success"
          icon="cube-outline"
          title="Đã tạo vận đơn, chờ GHN đến lấy hàng"
          text={`Đóng gói kiện hàng${o.handoverBefore ? ` và bàn giao trước ${formatDateTime(o.handoverBefore)}` : ''}; quá hạn đơn tự hủy.`}
          actions={cancelBtn}
        />
      );
    }
    case 'SHIPPING':
      return (
        <ActionBanner
          tone="info"
          icon="car-outline"
          title="GHN đang giao hàng"
          text={`Đã lấy hàng lúc ${formatDateTime(o.pickedAt)}.`}
        />
      );
    case 'DELIVERED':
      return (
        <ActionBanner
          tone="success"
          icon="cube-outline"
          title="Đã giao hàng thành công"
          text={`Giao lúc ${formatDateTime(o.deliveredAt)}. Đơn tự hoàn tất lúc ${formatDateTime(o.completeBefore)} nếu người mua chưa bấm "Đã nhận hàng".`}
        />
      );
    case 'COMPLETED':
      return (
        <ActionBanner
          tone="success"
          icon="checkmark-circle-outline"
          title="Đơn đã hoàn tất"
          text={
            cod
              ? 'Tiền chuyển sang khả dụng sau khi sàn đối soát tiền COD với GHN.'
              : 'Tiền của đơn đã chuyển sang khả dụng trong ví.'
          }
        />
      );
    case 'RETURNING':
      return (
        <ActionBanner
          tone="warn"
          icon="return-up-back"
          title="Giao không thành công, GHN đang hoàn hàng về shop"
          text={
            cod
              ? 'Người mua không phải trả tiền. Khi nhận lại kiện hàng, bạn xác nhận để nhập lại kho.'
              : 'Người mua được hoàn tiền hàng. Khi nhận lại kiện hàng, bạn xác nhận để nhập lại kho.'
          }
        />
      );
    case 'RETURNED':
      return (
        <ActionBanner
          tone="warn"
          icon="return-up-back"
          title="GHN đã hoàn kiện hàng về shop"
          text={`Kiểm tra hàng rồi xác nhận trước ${formatDateTime(o.returnCloseBefore)}. Quá hạn đơn tự đóng và hàng không được cộng lại kho.`}
          actions={
            <Button
              flex
              icon="cube-outline"
              title="Đã nhận hàng hoàn"
              disabled={busy}
              onPress={onReturnReceived}
            />
          }
        />
      );
    case 'FAILED':
      return (
        <ActionBanner
          tone="muted"
          icon="return-up-back"
          title="Đơn đã đóng: giao hàng không thành công"
        />
      );
    case 'INCIDENT':
      return (
        <ActionBanner
          tone="danger"
          icon="warning-outline"
          title="GHN báo kiện hàng gặp sự cố (thất lạc / hư hỏng)"
          text="Sàn đang xác minh với GHN. Nếu xác nhận sự cố, bạn được đền tiền hàng vào ví."
        />
      );
    case 'INCIDENT_RESOLVED':
      return (
        <ActionBanner
          tone="muted"
          icon="checkmark-circle-outline"
          title="Sàn đã xác nhận sự cố vận chuyển"
          text={`${o.incidentNote ?? ''}${o.sellerAmount !== null ? ` Bạn được đền ${formatMoney(o.sellerAmount)} vào ngăn khả dụng.` : ''}`}
        />
      );
    case 'CANCELLED':
      return (
        <ActionBanner
          tone="muted"
          icon="warning-outline"
          title={`Đã hủy bởi ${CANCEL_ACTOR[o.cancelledBy ?? 'SYSTEM']}${o.cancelledAt ? ` lúc ${formatDateTime(o.cancelledAt)}` : ''}`}
          text={`Lý do: ${o.cancelReason ?? ''}`}
        />
      );
    default:
      return (
        <ActionBanner
          tone="muted"
          icon="time-outline"
          title={
            o.paymentStatus === 'UNPAID'
              ? 'Người mua chưa thanh toán'
              : 'Đơn đang được sàn kiểm tra'
          }
          text={
            o.paymentStatus === 'UNPAID'
              ? 'Bạn chưa cần làm gì, đơn chưa trả sẽ tự hủy khi hết hạn.'
              : 'Bạn chưa cần làm gì, đơn sẽ sang Chờ xác nhận khi qua kiểm tra.'
          }
        />
      );
  }
}

/** Shop xác nhận đã nhận kiện hoàn và chọn dòng hàng nhập lại kho (mặc định chọn hết) */
function ReturnReceivedSheet({
  visible,
  onClose,
  order,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  order: SellerOrder;
  onSubmit: (restockItemIds: string[]) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [lastVisible, setLastVisible] = useState(false);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) setPicked(order.items.map((i) => i.id));
  }
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <ConfirmSheet
      visible={visible}
      onClose={onClose}
      title="Xác nhận đã nhận hàng hoàn"
      description="Chọn các dòng hàng còn bán được để cộng lại vào tồn kho. Bỏ chọn món bị hỏng, thiếu."
      confirmLabel={`Xác nhận (nhập lại ${picked.length}/${order.items.length} dòng)`}
      onConfirm={() => onSubmit(picked)}
    >
      {order.items.map((it) => (
        <CheckRow
          key={it.id}
          checked={picked.includes(it.id)}
          onToggle={() => toggle(it.id)}
          image={it.image}
          title={it.productName}
          subtitle={`${it.variantName ? `${it.variantName} · ` : ''}x${it.quantity}`}
        />
      ))}
    </ConfirmSheet>
  );
}
