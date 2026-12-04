/** Phần dùng chung cho trả hàng (giống apps/web/src/components/returns/return-parts.tsx) */
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Badge, Field, Img, Ionicons, notify, Row, T, type Tone } from '@/components/ui';
import type { ReturnHistoryEntry, ReturnItem, ReturnStatus } from '@/lib/after-sales-types';
import { API, api, fileField } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';
import { CANCEL_ACTOR } from '@/lib/order-labels';
import { checkImage } from '@/lib/image-check';
import { LIMITS } from '@/lib/limits';
import { PrivateImage } from '@/components/private-image';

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

export interface PickedImage {
  key: string;
  /** Ảnh xem trước trên máy */
  preview: string;
}

/**
 * Chọn và tải ảnh bằng chứng (JPG/PNG/WebP, số ảnh và dung lượng theo LIMITS) lên bucket riêng tư; trả danh sách mã ảnh.
 * Mỗi ảnh tải ngay khi chọn.
 */
export function ReturnImagePicker({
  value,
  onChange,
  max = LIMITS.returnMaxImages,
  disabled,
}: {
  value: PickedImage[];
  onChange: (next: PickedImage[]) => void;
  max?: number;
  disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(0);
  const latest = useRef(value);
  latest.current = value;

  const pick = async () => {
    const room = max - latest.current.length;
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: room,
    });
    if (r.canceled) return;
    const list = r.assets.slice(0, room);
    if (r.assets.length > room) notify(`Tối đa ${max} ảnh.`);
    setUploading((n) => n + list.length);
    for (const a of list) {
      const invalid = checkImage(a, LIMITS.returnImageMaxMb);
      if (invalid) {
        notify(invalid);
        setUploading((n) => n - 1);
        continue;
      }
      try {
        const form = new FormData();
        form.append('file', fileField(a));
        const { key } = await api<{ key: string }>(`${API.market}/uploads/return-image`, {
          method: 'POST',
          formData: form,
        });
        const next = [...latest.current, { key, preview: a.uri }];
        latest.current = next;
        onChange(next);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Chưa tải được ảnh.');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  return (
    <Row wrap>
      {value.map((img) => (
        <View key={img.key}>
          <PrivateImage localUri={img.preview} />
          <Pressable
            disabled={disabled}
            onPress={() => onChange(value.filter((i) => i.key !== img.key))}
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              backgroundColor: colors.card,
              borderRadius: radius.round,
            }}
          >
            <Ionicons name="close-circle" size={22} color={colors.danger} />
          </Pressable>
        </View>
      ))}
      {Array.from({ length: uploading }, (_, i) => (
        <View
          key={`up-${i}`}
          style={{
            width: 80,
            height: 80,
            borderRadius: radius.sm,
            backgroundColor: colors.neutralSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ActivityIndicator color={colors.primary} />
        </View>
      ))}
      {value.length + uploading < max ? (
        <Pressable
          disabled={disabled}
          onPress={() => void pick()}
          style={{
            width: 80,
            height: 80,
            borderRadius: radius.sm,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.faint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="camera-outline" size={22} color={colors.muted} />
          <T variant="caption">Thêm ảnh</T>
        </Pressable>
      ) : null}
    </Row>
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
