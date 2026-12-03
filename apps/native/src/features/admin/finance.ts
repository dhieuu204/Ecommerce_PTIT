/** Nhãn tài chính dùng ở Hoàn tiền và Đơn hàng (giống apps/web/src/pages/admin/refunds.tsx) */
import type { Tone } from '@/components/ui';
import type { AdminRefund, AdminRefundStatus } from '@/lib/order-types';

export const REFUND_STATUS: Record<AdminRefundStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ gửi lệnh', tone: 'info' },
  FAILED: { label: 'Lỗi, chờ thử lại', tone: 'warning' },
  UNKNOWN: { label: 'Chưa rõ, đang tra cứu', tone: 'warning' },
  NEEDS_MANUAL: { label: 'Cần hoàn tay', tone: 'danger' },
  SUCCEEDED: { label: 'Đã hoàn', tone: 'success' },
  MANUAL_DONE: { label: 'Đã hoàn tay', tone: 'success' },
};

export const REFUND_REASON: Record<AdminRefund['reason'], string> = {
  CANCELLED: 'Hủy đơn con',
  LATE_PAYMENT: 'Tiền về sau khi đơn hết hạn/hủy',
  DUPLICATE_PAYMENT: 'Trả trùng',
  DELIVERY_FAILED: 'Giao không thành công',
  INCIDENT: 'Sự cố vận chuyển',
  RETURN: 'Trả hàng',
  ADJUSTMENT: 'Điều chỉnh sau giải ngân',
};
