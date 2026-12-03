/**
 * Phần dùng chung của Kênh người bán (app native): khóa cache, nhãn trạng thái, khối giao diện nhỏ
 * (ảnh sản phẩm, dòng tiền, dải trạng thái, hộp chọn lý do, ô số, tải ảnh). Port từ apps/web/src/pages/seller
 * và apps/web/src/components/{orders,returns,vouchers}.
 */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Chip,
  Field,
  Img,
  Ionicons,
  notify,
  Row,
  Sheet,
  T,
  type IconName,
  type Tone,
} from '@/components/ui';
import { API, ApiError, api, fileField, getAccessToken } from '@/lib/api';
import type { CategoryNode, ProductStatus, SellerProduct, Voucher, VoucherState } from '@/lib/catalog-types';
import { SERVER_URL } from '@/lib/config';
import type { EarningStatus, WalletBucket, WalletTxType } from '@/lib/finance-types';
import type { ReturnStatus, WithdrawalStatus } from '@/lib/after-sales-types';
import { formatMoney, formatNumber } from '@/lib/format';
import type {
  CancelActor,
  RefundStatus,
  ShipmentStatus,
  ShippingFeeSource,
  ShopOrderStatus,
} from '@/lib/order-types';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { colors, radius } from '@/theme';

// ---------- Khóa cache ----------

export const SELLER_PRODUCTS_KEY = ['seller', 'products'] as const;
export const sellerProductKey = (id: string) => ['seller', 'product', id] as const;
export const stockHistoryKey = (id: string) => ['seller', 'stock-history', id] as const;
export const SELLER_ORDERS_KEY = ['seller', 'orders'] as const;
export const SELLER_RETURNS_KEY = ['seller', 'returns'] as const;
export const SELLER_REVIEWS_KEY = ['seller', 'reviews'] as const;
export const SELLER_VOUCHERS_KEY = ['seller', 'vouchers'] as const;
export const SELLER_WALLET_KEY = ['seller', 'wallet'] as const;

export const productPath = (id: string) => `${API.market}/shops/me/products/${id}`;

/** Chi tiết sản phẩm của shop mình (có tồn, lượng đang giữ của từng biến thể) */
export function useSellerProduct(id: string | null | undefined) {
  return useQuery({
    queryKey: sellerProductKey(id ?? ''),
    queryFn: () => api<SellerProduct>(productPath(id!)),
    enabled: !!id,
  });
}

/** Cây danh mục (2 cấp) để chọn danh mục sản phẩm, lọc danh sách */
export function useCategoryTree() {
  return useQuery({
    queryKey: ['seller', 'categories'],
    queryFn: () => api<CategoryNode[]>(`${API.market}/categories`),
    staleTime: 5 * 60_000,
  });
}

// ---------- Sản phẩm ----------

/** "Đen / 256GB"; sản phẩm không phân loại thì "Mặc định" */
export function variantLabel(v: { option1Value: string | null; option2Value: string | null }) {
  return [v.option1Value, v.option2Value].filter(Boolean).join(' / ') || 'Mặc định';
}

/** "290.000đ" hoặc "290.000đ – 1.290.000đ" */
export function priceRange(min: number, max: number) {
  return min === max ? formatMoney(min) : `${formatMoney(min)} – ${formatMoney(max)}`;
}

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  if (status === 'REMOVED') return <Badge label="Bị gỡ" tone="danger" />;
  return status === 'ACTIVE' ? (
    <Badge label="Đang bán" tone="success" />
  ) : (
    <Badge label="Đã ẩn" tone="neutral" />
  );
}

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
        backgroundColor: '#fff',
        overflow: 'hidden',
      }}
    >
      <Img uri={url} size={size - 2} contentFit="contain" />
    </View>
  );
}

/** Người làm trong lịch sử tồn: chỉ có userId, nên "Bạn" nếu là mình, còn lại mã rút gọn */
export function actorLabel(createdBy: string, myId: string | undefined) {
  return createdBy === myId ? 'Bạn' : `#${createdBy.slice(0, 8)}`;
}

// ---------- Đơn hàng ----------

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
  }
}

const ORDER_TONE: Record<ShopOrderStatus, Tone> = {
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
  return <Badge label={shopOrderStatusLabel(status, paid)} tone={ORDER_TONE[status]} />;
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

export const CANCEL_ACTOR: Record<CancelActor, string> = {
  BUYER: 'Người mua',
  SELLER: 'Shop',
  ADMIN: 'Quản trị viên',
  SYSTEM: 'Hệ thống',
};

/** Nhãn nguồn phí ship (SHIP-01) */
export const SHIPPING_SOURCE: Record<ShippingFeeSource, string> = {
  GHN: 'Theo giá GHN',
  FALLBACK: 'Phí dự phòng (GHN tạm lỗi)',
  FIXED: 'Phí cố định (chưa nối GHN)',
};

export const SELLER_CANCEL_REASONS = ['Hết hàng', 'Sai giá sản phẩm', 'Không liên lạc được người mua'];
export const DECLINE_CANCEL_REASONS = [
  'Đơn đã đóng gói, chuẩn bị giao',
  'Đã liên hệ, người mua đồng ý nhận',
];

/** Trạng thái GHN báo về → câu tiếng Việt cho hành trình đơn */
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

/** Thời gian còn lại tới một mốc: "3 giờ", "2 ngày" */
export function timeLeft(iso: string): string {
  const minutes = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 60000));
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}

// ---------- Trả hàng ----------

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
  return <Badge label={s.label} tone={s.tone} />;
}

// ---------- Voucher ----------

/** "Giảm 500.000đ" hoặc "Giảm 10% tối đa 300.000đ" */
export function discountText(v: Pick<Voucher, 'discountType' | 'value' | 'maxDiscount'>): string {
  if (v.discountType === 'AMOUNT') return `Giảm ${formatMoney(v.value)}`;
  return `Giảm ${v.value}%${v.maxDiscount ? ` tối đa ${formatMoney(v.maxDiscount)}` : ''}`;
}

/** Chữ to trên cuống vé: "500K", "1,5TR", "10%" */
export function discountShort(v: Pick<Voucher, 'discountType' | 'value'>): string {
  if (v.discountType === 'PERCENT') return `${v.value}%`;
  const short = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
  if (v.value >= 1_000_000) return `${short(v.value / 1_000_000)}TR`;
  if (v.value >= 1_000) return `${short(v.value / 1_000)}K`;
  return formatMoney(v.value);
}

export const minOrderText = (minOrder: number) =>
  minOrder > 0 ? `Đơn từ ${formatMoney(minOrder)}` : 'Mọi đơn hàng';

export const VOUCHER_STATE: Record<VoucherState, { label: string; tone: Tone }> = {
  RUNNING: { label: 'Đang diễn ra', tone: 'success' },
  UPCOMING: { label: 'Sắp diễn ra', tone: 'info' },
  ENDED: { label: 'Đã kết thúc', tone: 'neutral' },
};

/** Giới hạn nhập của form voucher (khớp VoucherDto của marketplace-service) */
export const VOUCHER_LIMITS = {
  codeMin: 4,
  codeMax: 20,
  nameMin: 3,
  nameMax: 100,
  amountMin: 1_000,
  percentMax: 90,
  maxDiscountMin: 1_000,
  money: 1_000_000_000,
  quantityMax: 1_000_000,
};

const VN_OFFSET_MS = 7 * 3600 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO (UTC) → "DD/MM/YYYY HH:mm" theo giờ Việt Nam, để nhập trong ô chữ */
export function isoToVnText(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "DD/MM/YYYY HH:mm" (giờ Việt Nam) → ISO (UTC); sai dạng thì null */
export function vnTextToIso(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi) - VN_OFFSET_MS;
  const check = new Date(ms + VN_OFFSET_MS);
  if (check.getUTCDate() !== d) return null;
  return new Date(ms).toISOString();
}

/** Bây giờ làm tròn lên phút sau, cộng thêm số phút, dạng chữ giờ Việt Nam */
export function nowVnText(addMinutes = 0): string {
  const ms = Math.ceil(Date.now() / 60_000) * 60_000 + addMinutes * 60_000;
  return isoToVnText(new Date(ms));
}

// ---------- Tài chính ----------

export const EARNING_STATUS: Record<EarningStatus, { label: string; tone: Tone }> = {
  UNPAID: { label: 'Chưa có tiền', tone: 'neutral' },
  HELD: { label: 'Đang giữ', tone: 'warning' },
  AVAILABLE: { label: 'Khả dụng', tone: 'success' },
  EXPIRED: { label: 'Hết hạn thanh toán', tone: 'neutral' },
  CANCELLED: { label: 'Đơn đã hủy', tone: 'neutral' },
  FAILED: { label: 'Giao thất bại', tone: 'danger' },
  COMPENSATED: { label: 'Đã đền sự cố', tone: 'info' },
  REFUNDED: { label: 'Trả hàng, hoàn toàn bộ', tone: 'neutral' },
};

export const TX_TYPE: Record<WalletTxType, { label: string; icon: IconName }> = {
  HELD: { label: 'Tiền đơn hàng vào ví', icon: 'arrow-down-outline' },
  RELEASED: { label: 'Chuyển sang khả dụng', icon: 'swap-horizontal-outline' },
  REVERSED: { label: 'Trừ lại', icon: 'arrow-up-outline' },
  COMPENSATION: { label: 'Đền hàng thất lạc / hư hỏng', icon: 'shield-checkmark-outline' },
  RETURN_DEDUCTED: { label: 'Trừ phần hàng trả', icon: 'return-down-back-outline' },
  LOCKED: { label: 'Khóa tiền cho yêu cầu rút', icon: 'lock-closed-outline' },
  UNLOCKED: { label: 'Mở khóa tiền (yêu cầu rút không thực hiện)', icon: 'lock-open-outline' },
  WITHDRAWN: { label: 'Sàn đã chuyển khoản cho shop', icon: 'business-outline' },
  ADJUSTMENT: { label: 'Điều chỉnh của sàn', icon: 'scale-outline' },
};

export const WITHDRAWAL_STATUS: Record<WithdrawalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ sàn duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã duyệt, chờ chuyển khoản', tone: 'info' },
  PAID: { label: 'Đã chuyển khoản', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
  FAILED: { label: 'Chuyển khoản lỗi', tone: 'danger' },
};

export const BUCKET: Record<WalletBucket, string> = {
  PENDING: 'Đang giữ',
  AVAILABLE: 'Khả dụng',
  LOCKED: 'Đang khóa',
};

// ---------- Khối giao diện ----------

/** Dòng tiền: nhãn (gợi ý nhỏ) ... số tiền; minus = khoản trừ */
export function MoneyRow({
  label,
  value,
  hint,
  minus,
  strong,
}: {
  label: string;
  value: number;
  hint?: string;
  minus?: boolean;
  strong?: boolean;
}) {
  return (
    <Row between style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1, paddingRight: 8 }}>
        <T bold={strong}>{label}</T>
        {hint ? <T variant="caption">{hint}</T> : null}
      </View>
      <T bold={strong} color={strong ? colors.primary : undefined}>
        {minus && value > 0 ? '-' : ''}
        {formatMoney(value)}
      </T>
    </Row>
  );
}

const BANNER: Record<'info' | 'warn' | 'danger' | 'success' | 'muted', { bg: string; fg: string }> = {
  info: { bg: colors.infoSoft, fg: colors.info },
  warn: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  success: { bg: colors.successSoft, fg: colors.success },
  muted: { bg: '#F3F4F6', fg: colors.muted },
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
    <View style={{ backgroundColor: '#fff', borderRadius: radius.md, padding: 12, gap: 10 }}>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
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
        backgroundColor: checked ? colors.primarySoft : '#fff',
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
        backgroundColor: selected ? colors.primarySoft : '#fff',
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

/**
 * Hộp chọn lý do (hủy đơn, từ chối yêu cầu hủy...): chọn lý do có sẵn hoặc "Khác" rồi tự ghi.
 * Lý do ít nhất 3 ký tự (giống web).
 */
export function ReasonSheet({
  visible,
  onClose,
  title,
  description,
  reasons,
  confirmLabel,
  destructive = true,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  reasons: string[];
  confirmLabel: string;
  destructive?: boolean;
  onSubmit: (reason: string) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setPicked(null);
      setOther('');
    }
  }, [visible]);
  const isOther = picked === 'Khác';
  const reason = isOther ? other.trim() : (picked ?? '');
  const valid = reason.length >= 3;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={confirmLabel}
          variant={destructive ? 'danger' : 'primary'}
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await onSubmit(reason);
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
      <View style={{ gap: 8 }}>
        {description ? <T muted>{description}</T> : null}
        {[...reasons, 'Khác'].map((r) => (
          <RadioRow key={r} selected={picked === r} onPress={() => setPicked(r)} title={r} />
        ))}
        {isOther ? (
          <Field
            placeholder="Nhập lý do (ít nhất 3 ký tự)"
            value={other}
            onChangeText={setOther}
            multiline
            maxLength={500}
          />
        ) : null}
      </View>
    </Sheet>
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

// ---------- Ảnh ----------

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Mở thư viện ảnh của máy; trả danh sách ảnh đã chọn (rỗng khi hủy hoặc không cho quyền) */
export async function pickImages(max: number): Promise<ImagePicker.ImagePickerAsset[]> {
  if (max <= 0) return [];
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    notify('Bạn cần cho phép app truy cập ảnh để chọn ảnh.');
    return [];
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: max > 1,
    selectionLimit: max,
    quality: 0.85,
  });
  if (res.canceled) return [];
  return res.assets.slice(0, max);
}

/** Kiểm loại và dung lượng ảnh trước khi gửi; trả câu lỗi hoặc null */
export function checkImage(asset: ImagePicker.ImagePickerAsset, maxMb: number): string | null {
  if (asset.mimeType && !IMAGE_TYPES.includes(asset.mimeType)) {
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.';
  }
  if (asset.fileSize && asset.fileSize > maxMb * 1024 * 1024) return `Ảnh tối đa ${maxMb} MB.`;
  return null;
}

/** Tải một ảnh lên (multipart, trường `file`); trả phản hồi của máy chủ */
export async function uploadImage<R>(path: string, asset: ImagePicker.ImagePickerAsset): Promise<R> {
  const form = new FormData();
  form.append('file', fileField(asset));
  return api<R>(path, { method: 'POST', formData: form });
}

/** Lỗi tải ảnh sản phẩm dễ hiểu */
export function uploadError(e: unknown, maxMb = PRODUCT_LIMITS.imageMaxMb): string {
  if (e instanceof ApiError) {
    if (e.code === 'INVALID_IMAGE') return 'File không phải ảnh JPG, PNG hoặc WebP.';
    if (e.code === 'FILE_TOO_LARGE') return `Ảnh tối đa ${maxMb} MB.`;
    return e.message;
  }
  return 'Tải ảnh không thành công, bạn thử lại.';
}

/**
 * Ảnh bằng chứng trong bucket riêng tư (trả hàng): tải kèm vé đăng nhập.
 * Đường dẫn: `${API.market}/${khóa ảnh}` (khóa dạng return-images/...).
 */
export function EvidenceImage({ imageKey, size = 80 }: { imageKey: string; size?: number }) {
  const token = getAccessToken();
  return (
    <Image
      source={{
        uri: `${SERVER_URL}${API.market}/${imageKey}`,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }}
      contentFit="cover"
      style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: '#F3F4F6' }}
    />
  );
}

export function EvidenceGallery({ keys, empty }: { keys: string[]; empty?: string }) {
  if (keys.length === 0) return empty ? <T variant="caption">{empty}</T> : null;
  return (
    <Row wrap gap={8}>
      {keys.map((k) => (
        <EvidenceImage key={k} imageKey={k} />
      ))}
    </Row>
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
            <Ionicons name={uploading ? 'hourglass-outline' : 'camera-outline'} size={24} color={colors.muted} />
          </Pressable>
        ) : null}
      </Row>
      <T variant="caption">JPG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh, tối đa {max} ảnh.</T>
    </View>
  );
}

/** Hàng nút lọc nhỏ (chip) cuộn ngang được */
export function ChipRow<V extends string | number>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: Array<{ value: V; label: string }>;
  onChange: (v: V) => void;
}) {
  return (
    <Row wrap gap={6}>
      {options.map((o) => (
        <Chip key={String(o.value)} label={o.label} active={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </Row>
  );
}
