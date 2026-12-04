/**
 * Nhãn và huy hiệu trạng thái của Kênh người bán (sản phẩm, đơn, vận đơn, trả hàng, ví), port từ
 * apps/web/src/pages/seller và apps/web/src/components/{orders,returns}.
 */
import { Badge, type IconName, type Tone } from '@/components/ui';
import type { ReturnStatus, WithdrawalStatus } from '@/lib/after-sales-types';
import type { ProductStatus } from '@/lib/catalog-types';
import type { EarningStatus, WalletBucket, WalletTxType } from '@/lib/finance-types';
import { formatMoney } from '@/lib/format';
import type { RefundStatus, ShipmentStatus, ShopOrderStatus } from '@/lib/order-types';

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
