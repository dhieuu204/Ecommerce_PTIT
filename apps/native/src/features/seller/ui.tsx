/**
 * Khối giao diện nhỏ của Kênh người bán: ảnh sản phẩm, dải trạng thái, ô chọn, ô số, hộp xác nhận,
 * chọn ảnh bằng chứng.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import {
  Button,
  Field,
  Img,
  Ionicons,
  notify,
  Row,
  Sheet,
  T,
  type IconName,
} from '@/components/ui';
import { API } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadImage } from '@/lib/image-upload';
import { colors, radius } from '@/theme';

/** Ảnh vuông nền trắng (ảnh sản phẩm vẽ trên nền trắng nên hiện trọn ảnh) */
export function ProductThumb({ url, size = 56 }: { url: string | null; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        overflow: 'hidden',
      }}
    >
      <Img uri={url} size={size - 2} contentFit="contain" />
    </View>
  );
}

const BANNER: Record<'info' | 'warn' | 'danger' | 'success' | 'muted', { bg: string; fg: string }> =
  {
    info: { bg: colors.infoSoft, fg: colors.info },
    warn: { bg: colors.warningSoft, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    success: { bg: colors.successSoft, fg: colors.success },
    muted: { bg: colors.neutralSoft, fg: colors.muted },
  };

/** Dải trạng thái trên cùng trang chi tiết: biểu tượng, tiêu đề, giải thích, nút việc cần làm */
export function ActionBanner({
  tone,
  icon,
  title,
  text,
  actions,
}: {
  tone: keyof typeof BANNER;
  icon: IconName;
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
}) {
  const t = BANNER[tone];
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.md, padding: 12, gap: 10 }}>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.round,
            backgroundColor: t.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={22} color={t.fg} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="subtitle">{title}</T>
          {typeof text === 'string' ? <T muted>{text}</T> : text}
        </View>
      </Row>
      {actions ? (
        <Row gap={8} wrap>
          {actions}
        </Row>
      ) : null}
    </View>
  );
}

/** Ô chọn có dấu tích (chọn dòng nhập lại kho...) */
export function CheckRow({
  checked,
  onToggle,
  title,
  subtitle,
  image,
}: {
  checked: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string;
  image?: string | null;
}) {
  return (
    <Pressable
      onPress={onToggle}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        borderWidth: 1,
        borderRadius: radius.md,
        borderColor: checked ? colors.primary : colors.border,
        backgroundColor: checked ? colors.primarySoft : colors.card,
      }}
    >
      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={22}
        color={checked ? colors.primary : colors.faint}
      />
      {image !== undefined ? <ProductThumb url={image} size={40} /> : null}
      <View style={{ flex: 1 }}>
        <T numberOfLines={2}>{title}</T>
        {subtitle ? <T variant="caption">{subtitle}</T> : null}
      </View>
    </Pressable>
  );
}

/** Ô chọn một trong vài phương án (radio) */
export function RadioRow({
  selected,
  onPress,
  title,
  text,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  text?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        borderWidth: 1,
        borderRadius: radius.md,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.card,
      }}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? colors.primary : colors.faint}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold>{title}</T>
        {text ? <T variant="caption">{text}</T> : null}
      </View>
    </Pressable>
  );
}

/** Ô nhập số nguyên (tiền, tồn, khối lượng): hiện có dấu chấm ngăn nghìn, trả number | null */
export function NumberField({
  label,
  value,
  onChange,
  error,
  hint,
  suffix,
  placeholder,
  editable = true,
  maxDigits = 12,
}: {
  label?: string;
  value: number | null;
  onChange: (v: number | null) => void;
  error?: string;
  hint?: string;
  suffix?: string;
  placeholder?: string;
  editable?: boolean;
  maxDigits?: number;
}) {
  const shown = value === null ? '' : formatNumber(value);
  return (
    <Field
      label={label ? (suffix ? `${label} (${suffix})` : label) : undefined}
      value={shown}
      onChangeText={(t) => {
        const digits = t.replace(/\D/g, '').slice(0, maxDigits);
        onChange(digits ? Number(digits) : null);
      }}
      keyboardType="number-pad"
      placeholder={placeholder}
      error={error}
      hint={hint}
      editable={editable}
    />
  );
}

/** Hộp xác nhận có nội dung tùy ý (chọn dòng nhập kho, phương án...) */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  description,
  confirmLabel,
  danger,
  disabled,
  onConfirm,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={confirmLabel}
          variant={danger ? 'danger' : 'primary'}
          loading={busy}
          disabled={disabled}
          onPress={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onClose();
            } catch {
              // lỗi đã báo ở nơi gọi
            } finally {
              setBusy(false);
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

/** Ảnh bằng chứng đã chọn và tải lên (mã ảnh để gửi kèm yêu cầu, ảnh xem trước trên máy) */
export interface PickedImage {
  key: string;
  preview: string;
}

/** Chọn và tải ảnh bằng chứng (tối đa 5 MB mỗi ảnh) lên bucket riêng tư; trả danh sách mã ảnh */
export function EvidencePicker({
  value,
  onChange,
  max = 6,
}: {
  value: PickedImage[];
  onChange: (next: PickedImage[]) => void;
  max?: number;
}) {
  const [uploading, setUploading] = useState(false);
  const add = async () => {
    const assets = await pickImages(max - value.length);
    if (!assets.length) return;
    setUploading(true);
    let next = [...value];
    for (const a of assets) {
      const err = checkImage(a, 5);
      if (err) {
        notify(err);
        continue;
      }
      try {
        const { key } = await uploadImage<{ key: string }>(`${API.market}/uploads/return-image`, a);
        next = [...next, { key, preview: a.uri }];
        onChange(next);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Chưa tải được ảnh.');
      }
    }
    setUploading(false);
  };
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">Ảnh chứng minh</T>
      <Row wrap gap={8}>
        {value.map((img) => (
          <View key={img.key}>
            <Img uri={img.preview} size={72} style={{ borderRadius: radius.md }} />
            <Pressable
              onPress={() => onChange(value.filter((x) => x.key !== img.key))}
              style={{ position: 'absolute', top: -6, right: -6 }}
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={22} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        {value.length < max ? (
          <Pressable
            onPress={add}
            disabled={uploading}
            style={{
              width: 72,
              height: 72,
              borderRadius: radius.md,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: colors.faint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={uploading ? 'hourglass-outline' : 'camera-outline'}
              size={24}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </Row>
      <T variant="caption">JPG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh, tối đa {max} ảnh.</T>
    </View>
  );
}
