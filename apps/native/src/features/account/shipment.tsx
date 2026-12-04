/** Khối vận chuyển của đơn con (giống apps/web/src/components/orders/shipment-parts.tsx) */
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Ionicons, Row, T, type Tone } from '@/components/ui';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { PaymentMethod, Shipment, ShipmentStatus } from '@/lib/order-types';
import { colors, radius } from '@/theme';

const GHN_STATUS: Record<string, string> = {
  ready_to_pick: 'Đã tạo vận đơn, chờ GHN lấy hàng',
  picking: 'Nhân viên GHN đang đến lấy hàng',
  money_collect_picking: 'Nhân viên GHN đang đến lấy hàng',
  picked: 'GHN đã lấy hàng',
  storing: 'Hàng đã nhập kho GHN',
  transporting: 'Đang luân chuyển giữa các kho',
  sorting: 'Đang phân loại tại kho',
  delivering: 'Nhân viên GHN đang giao hàng',
  money_collect_delivering: 'Nhân viên GHN đang giao hàng',
  delivery_fail: 'Giao hàng không thành công',
  delivered: 'Giao hàng thành công',
  waiting_to_return: 'Chờ hoàn hàng về shop',
  return: 'Đang hoàn hàng về shop',
  return_transporting: 'Đang hoàn hàng về shop',
  return_sorting: 'Đang hoàn hàng về shop',
  returning: 'Đang hoàn hàng về shop',
  returned: 'Đã hoàn hàng về shop',
  cancel: 'Vận đơn đã hủy',
  lost: 'Hàng bị thất lạc',
  damage: 'Hàng bị hư hỏng',
  exception: 'Vận đơn gặp sự cố',
  return_fail: 'Hoàn hàng không thành công',
};

export const ghnStatusLabel = (s: string) => GHN_STATUS[s.toLowerCase()] ?? s;

export const SHIPMENT_STATUS: Record<ShipmentStatus, { label: string; tone: Tone }> = {
  CREATING: { label: 'Đang tạo vận đơn', tone: 'warning' },
  UNKNOWN: { label: 'Đang kiểm tra với GHN', tone: 'warning' },
  CREATE_FAILED: { label: 'Tạo vận đơn lỗi', tone: 'danger' },
  READY_TO_PICK: { label: 'Chờ GHN lấy hàng', tone: 'info' },
  PICKED: { label: 'Đang giao', tone: 'info' },
  DELIVERED: { label: 'Đã giao', tone: 'success' },
  RETURNING: { label: 'Đang hoàn hàng', tone: 'danger' },
  RETURNED: { label: 'Đã hoàn về shop', tone: 'neutral' },
  CANCELLING: { label: 'Đang hủy vận đơn', tone: 'warning' },
  CANCELLED: { label: 'Đã hủy vận đơn', tone: 'neutral' },
  LOST: { label: 'Thất lạc / hư hỏng', tone: 'danger' },
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  VNPAY: 'VNPay',
  COD: 'Thanh toán khi nhận hàng (COD)',
};

/** Mã (vận đơn, đơn hàng) chạm để sao chép */
export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      onPress={() => {
        void Clipboard.setStringAsync(code).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <T bold>{code}</T>
      <Ionicons
        name={copied ? 'checkmark' : 'copy-outline'}
        size={14}
        color={copied ? colors.success : colors.muted}
      />
    </Pressable>
  );
}

/** Mã vận đơn GHN, trạng thái, số lần giao thất bại, hành trình */
export function ShipmentPanel({
  shipment,
  forSeller = false,
}: {
  shipment: Omit<Shipment, 'failedAttempts'> & { failedAttempts?: number };
  forSeller?: boolean;
}) {
  const tracking = shipment.tracking ?? [];
  const s = SHIPMENT_STATUS[shipment.status];
  return (
    <View style={{ gap: 8, backgroundColor: colors.subtle, borderRadius: radius.sm, padding: 10 }}>
      <Row wrap>
        <Ionicons name="car-outline" size={16} color={colors.muted} />
        <T muted>{shipment.simulated ? 'Vận đơn' : 'GHN'}</T>
        {shipment.ghnCode ? <CopyCode code={shipment.ghnCode} /> : <T muted>Chưa có mã</T>}
        {s ? <Badge label={s.label} tone={s.tone} /> : null}
        {shipment.simulated ? <Badge label="MÔ PHỎNG" tone="info" /> : null}
      </Row>
      {shipment.failedAttempts && shipment.failedAttempts > 0 ? (
        <T variant="caption" color={colors.warning}>
          Giao không thành công {shipment.failedAttempts} lần
        </T>
      ) : null}
      {forSeller && shipment.fee !== null ? (
        <T variant="caption">Phí GHN tính: {formatMoney(shipment.fee)} (sàn chịu)</T>
      ) : null}
      {forSeller && shipment.lastError ? (
        <T variant="caption" color={colors.danger}>
          {shipment.lastError}
        </T>
      ) : null}
      {tracking.map((t, i) => (
        <Row key={`${t.happenedAt}-${i}`} style={{ alignItems: 'flex-start' }}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: radius.round,
              marginTop: 4,
              backgroundColor: i === 0 ? colors.success : colors.border,
            }}
          />
          <View style={{ flex: 1 }}>
            <T bold={i === 0}>{ghnStatusLabel(t.ghnStatus)}</T>
            {t.note ? (
              <T variant="caption" color={colors.text}>
                {t.note}
              </T>
            ) : null}
            <T variant="caption">{formatDateTime(t.happenedAt)}</T>
          </View>
        </Row>
      ))}
    </View>
  );
}
