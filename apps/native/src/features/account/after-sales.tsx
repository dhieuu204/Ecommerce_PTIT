/** Phần dùng chung cho trả hàng (giống apps/web/src/components/returns/return-parts.tsx) */
export type { PickedImage } from '@/components/evidence-picker';
import { View } from 'react-native';
import { EvidenceImagePicker, type EvidenceImagePickerProps } from '@/components/evidence-picker';
import { Badge, Field, Img, Row, T, type Tone } from '@/components/ui';
import type { ReturnHistoryEntry, ReturnItem, ReturnStatus } from '@/lib/after-sales-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';
import { CANCEL_ACTOR } from '@/lib/order-labels';
import { LIMITS } from '@/lib/limits';

export const RETURN_STATUS: Record<ReturnStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: 'Chờ shop trả lời', tone: 'warning' },
  REJECTED: { label: 'Shop từ chối', tone: 'danger' },
  DISPUTED: { label: 'Đang khiếu nại', tone: 'warning' },
  SHIPPING_BACK: { label: 'Đang gửi hàng về shop', tone: 'info' },
  RECEIVED: { label: 'Shop đang kiểm hàng', tone: 'info' },
  REFUNDING: { label: 'Đang hoàn tiền', tone: 'warning' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'success' },
  CLOSED: { label: 'Đã đóng, không hoàn tiền', tone: 'neutral' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  const s = RETURN_STATUS[status];
  return <Badge label={s?.label ?? status} tone={s?.tone ?? 'neutral'} />;
}

/** Chọn và tải ảnh bằng chứng trả hàng (bucket riêng tư); mỗi ảnh tải ngay khi chọn */
export function ReturnImagePicker({
  max = LIMITS.returnMaxImages,
  ...props
}: Omit<EvidenceImagePickerProps, 'uploadPath' | 'maxMb' | 'max'> & { max?: number }) {
  return (
    <EvidenceImagePicker
      {...props}
      uploadPath={`${API.market}/uploads/return-image`}
      max={max}
      maxMb={LIMITS.returnImageMaxMb}
    />
  );
}

/** Các món trả: ảnh, tên, phân loại, số trả / số đã mua, tiền hoàn của món */
export function ReturnItemsList({
  items,
  showRestock,
}: {
  items: ReturnItem[];
  showRestock?: boolean;
}) {
  return (
    <View style={{ gap: 10 }}>
      {items.map((it) => (
        <Row key={it.orderItemId} style={{ alignItems: 'flex-start' }}>
          <Img uri={it.image} size={52} style={{ borderRadius: radius.sm }} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={2}>{it.productName}</T>
            {it.variantName ? <T variant="caption">{it.variantName}</T> : null}
            <T variant="caption">
              Trả {it.quantity}/{it.purchasedQuantity} · giá {formatMoney(it.price)}
              {showRestock && it.restocked ? ' · đã nhập lại kho' : ''}
            </T>
          </View>
          <T bold>{formatMoney(it.refundAmount)}</T>
        </Row>
      ))}
    </View>
  );
}

/** Các bước đã qua của yêu cầu (mới nhất trên cùng) */
export function ReturnTimeline({ history }: { history: ReturnHistoryEntry[] }) {
  const rows = [...history].reverse();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((h, i) => (
        <Row key={`${h.at}-${i}`} style={{ alignItems: 'flex-start' }}>
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: radius.round,
              borderWidth: 2,
              borderColor: i === 0 ? colors.primary : colors.border,
              marginTop: 2,
            }}
          />
          <View style={{ flex: 1 }}>
            <T bold={i === 0}>{RETURN_STATUS[h.status]?.label ?? h.status}</T>
            {h.note ? (
              <T variant="caption" color={colors.text}>
                {h.note}
              </T>
            ) : null}
            <T variant="caption">
              {formatDateTime(h.at)} · {h.actorName ?? CANCEL_ACTOR[h.actorType]}
            </T>
          </View>
        </Row>
      ))}
    </View>
  );
}

/** Ô nhập lời trình bày nhiều dòng có đếm ký tự */
export function StatementBox({
  label,
  value,
  onChange,
  min,
  max = 1000,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  min: number;
  max?: number;
  placeholder: string;
}) {
  const len = value.trim().length;
  return (
    <Field
      label={label}
      value={value}
      onChangeText={onChange}
      maxLength={max}
      multiline
      placeholder={placeholder}
      hint={len < min ? `Ít nhất ${min} ký tự (đang có ${len})` : `${len}/${max}`}
    />
  );
}
