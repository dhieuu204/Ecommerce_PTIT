/**
 * Phần dùng chung cho đơn hàng phía người mua (giống apps/web/src/components/orders/order-parts.tsx):
 * nhãn trạng thái, dòng hàng, dòng tiền, lịch sử, hộp nhập lý do, đếm ngược.
 */
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Img,
  Ionicons,
  Row,
  Sheet,
  T,
  type IconName,
  type Tone,
} from '@/components/ui';
import { formatDateTime, formatMoney } from '@/lib/format';
import { CANCEL_ACTOR } from '@/lib/order-labels';
import type { OrderHistoryRow, OrderItem, RefundStatus, ShopOrderStatus } from '@/lib/order-types';
import { colors, radius } from '@/theme';

/** Tên trạng thái đơn con. PENDING tùy đơn đã trả chưa: "Chờ thanh toán" / "Chờ duyệt đơn" */
export function shopOrderStatusLabel(status: ShopOrderStatus, paid: boolean): string {
  switch (status) {
    case 'PENDING':
      return paid ? 'Chờ duyệt đơn' : 'Chờ thanh toán';
    case 'TO_CONFIRM':
      return 'Chờ shop xác nhận';
    case 'CONFIRMED':
      return 'Chờ giao hàng';
    case 'CANCEL_REQUESTED':
      return 'Đang xin hủy';
    case 'CANCELLED':
      return 'Đã hủy';
    case 'SHIPPING':
      return 'Đang giao';
    case 'DELIVERED':
      return 'Đã giao';
    case 'COMPLETED':
      return 'Hoàn tất';
    case 'RETURNING':
      return 'Giao không thành công, đang hoàn hàng';
    case 'RETURNED':
      return 'Đã hoàn hàng về shop';
    case 'FAILED':
      return 'Giao không thành công';
    case 'INCIDENT':
      return 'Sự cố vận chuyển';
    case 'INCIDENT_RESOLVED':
      return 'Đã xử lý sự cố';
    default:
      return status;
  }
}

const STATUS_TONE: Record<ShopOrderStatus, Tone> = {
  PENDING: 'warning',
  TO_CONFIRM: 'info',
  CONFIRMED: 'info',
  CANCEL_REQUESTED: 'warning',
  CANCELLED: 'neutral',
  SHIPPING: 'info',
  DELIVERED: 'success',
  COMPLETED: 'success',
  RETURNING: 'danger',
  RETURNED: 'warning',
  FAILED: 'neutral',
  INCIDENT: 'danger',
  INCIDENT_RESOLVED: 'neutral',
};

export function ShopOrderStatusBadge({ status, paid }: { status: ShopOrderStatus; paid: boolean }) {
  return (
    <Badge label={shopOrderStatusLabel(status, paid)} tone={STATUS_TONE[status] ?? 'neutral'} />
  );
}

const REFUND: Record<Exclude<RefundStatus, 'NONE'>, { label: string; tone: Tone }> = {
  PROCESSING: { label: 'Đang hoàn tiền', tone: 'warning' },
  NEEDS_MANUAL: { label: 'Sàn đang hoàn tiền thủ công', tone: 'warning' },
  SUCCEEDED: { label: 'Đã hoàn tiền', tone: 'success' },
  MANUAL_DONE: { label: 'Đã hoàn tiền (chuyển khoản)', tone: 'success' },
};

export function RefundBadge({ status }: { status: RefundStatus }) {
  if (status === 'NONE') return null;
  const r = REFUND[status];
  return <Badge label={r.label} tone={r.tone} />;
}

/** Số bước sau "Đặt hàng/Thanh toán" đã qua theo trạng thái */
const PROGRESS: Partial<Record<ShopOrderStatus, number>> = {
  PENDING: 0,
  TO_CONFIRM: 0,
  CONFIRMED: 1,
  CANCEL_REQUESTED: 1,
  SHIPPING: 2,
  DELIVERED: 3,
  COMPLETED: 4,
};

/** Tiến trình đơn con (dọc): bước đã qua tô màu, bước đang chờ viền cam */
export function OrderProgress({
  status,
  cod,
  paid,
  at,
}: {
  status: ShopOrderStatus;
  cod: boolean;
  paid: boolean;
  at: {
    placed: string | null;
    paid: string | null;
    confirmed: string | null;
    shipped: string | null;
    delivered: string | null;
    completed: string | null;
  };
}) {
  const passed = PROGRESS[status];
  if (passed === undefined) return null;
  const steps: Array<{ label: string; icon: IconName; at: string | null }> = [
    { label: 'Đặt hàng', icon: 'receipt-outline', at: at.placed },
    ...(cod ? [] : [{ label: 'Thanh toán', icon: 'card-outline' as IconName, at: at.paid }]),
    { label: 'Shop xác nhận', icon: 'clipboard-outline', at: at.confirmed },
    { label: 'Đang giao', icon: 'car-outline', at: at.shipped },
    { label: 'Đã giao', icon: 'home-outline', at: at.delivered },
    { label: 'Hoàn tất', icon: 'checkmark-circle-outline', at: at.completed },
  ];
  const done = (cod || !paid ? 1 : 2) + passed;
  return (
    <Row style={{ alignItems: 'flex-start' }} gap={2}>
      {steps.map((s, i) => {
        const isDone = i < done;
        const isNow = i === done;
        return (
          <View key={s.label} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: radius.round,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isDone
                  ? colors.primary
                  : isNow
                    ? colors.primarySoft
                    : colors.neutralSoft,
                borderWidth: isNow ? 2 : 0,
                borderColor: colors.primary,
              }}
            >
              <Ionicons
                name={s.icon}
                size={14}
                color={isDone ? colors.onPrimary : isNow ? colors.primary : colors.faint}
              />
            </View>
            <T
              variant="caption"
              center
              color={isDone || isNow ? colors.text : colors.faint}
              style={{ fontSize: 10 }}
            >
              {s.label}
            </T>
          </View>
        );
      })}
    </Row>
  );
}

/** Một dòng hàng trong đơn: ảnh, tên, phân loại, giá × số lượng */
export function OrderItemRow({ item, link = true }: { item: OrderItem; link?: boolean }) {
  return (
    <Pressable
      disabled={!link}
      onPress={() => router.push(`/product/${item.productId}`)}
      style={{ flexDirection: 'row', gap: 10 }}
    >
      <Img uri={item.image} size={60} style={{ borderRadius: radius.sm }} />
      <View style={{ flex: 1, gap: 2 }}>
        <T numberOfLines={2}>{item.productName}</T>
        {item.variantName ? <T variant="caption">Phân loại: {item.variantName}</T> : null}
        <Row between>
          <T variant="caption">x{item.quantity}</T>
          <Row gap={6}>
            {item.originalPrice && item.originalPrice > item.price ? (
              <T variant="caption" style={{ textDecorationLine: 'line-through' }}>
                {formatMoney(item.originalPrice)}
              </T>
            ) : null}
            <T color={colors.primary}>{formatMoney(item.price)}</T>
          </Row>
        </Row>
      </View>
    </Pressable>
  );
}

/** Trạng thái kết thúc không thành công: tô đỏ ở mốc mới nhất */
const BAD_END: ShopOrderStatus[] = ['CANCELLED', 'FAILED', 'INCIDENT', 'RETURNING'];

/** Lịch sử trạng thái của một đơn con (mới nhất trên cùng) */
export function OrderTimeline({ history, paid }: { history: OrderHistoryRow[]; paid: boolean }) {
  const rows = [...history].reverse();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((h, i) => {
        const bad = BAD_END.includes(h.toStatus);
        const color = i === 0 ? (bad ? colors.danger : colors.success) : colors.faint;
        return (
          <Row key={`${h.toStatus}-${h.createdAt}-${i}`} style={{ alignItems: 'flex-start' }}>
            <Ionicons
              name={i === 0 && !bad ? 'checkmark-circle' : 'ellipse'}
              size={i === 0 ? 18 : 10}
              color={color}
              style={{ marginTop: i === 0 ? 0 : 4, width: 18, textAlign: 'center' }}
            />
            <View style={{ flex: 1 }}>
              <T bold={i === 0}>
                {shopOrderStatusLabel(h.toStatus, paid || h.toStatus !== 'PENDING')}
              </T>
              {h.note ? (
                <T variant="caption" color={colors.text}>
                  {h.note}
                </T>
              ) : null}
              <T variant="caption">
                {formatDateTime(h.createdAt)} · {h.actorName ?? CANCEL_ACTOR[h.actorType]}
              </T>
            </View>
          </Row>
        );
      })}
    </View>
  );
}

/** Hộp xác nhận một bước có thêm nội dung (Đã nhận hàng...) */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  description,
  confirmLabel,
  onConfirm,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  children?: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Sheet
      visible={visible}
      onClose={() => !pending && onClose()}
      title={title}
      footer={
        <Button
          title={confirmLabel}
          loading={pending}
          onPress={async () => {
            setPending(true);
            try {
              await onConfirm();
              onClose();
            } catch {
              // người gọi tự báo lỗi
            } finally {
              setPending(false);
            }
          }}
        />
      }
    >
      <View style={{ gap: 10 }}>
        {description ? <T muted>{description}</T> : null}
        {children}
      </View>
    </Sheet>
  );
}
