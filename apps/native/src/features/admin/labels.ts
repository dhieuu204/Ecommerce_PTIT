/** Nhãn trạng thái dùng trong khu quản trị (giống apps/web/src/pages/admin/labels.tsx) */
import type { Tone } from '@/components/ui';
import type { ApprovalStatus, ApprovalType, UserStatus } from '@/lib/admin-types';
import { elapsed } from '@/lib/format';
import type { Permission } from '@/lib/types';

/** Hồ sơ chờ quá số giờ này thì tô đỏ "Đã chờ" (chỉ để admin chú ý) */
export const OVERDUE_HOURS = 24;

export const APPROVAL_STATUS: Record<ApprovalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã duyệt', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
  REPLACED: { label: 'Đã bị thay', tone: 'neutral' },
};

export const APPROVAL_TYPE: Record<ApprovalType, string> = {
  REGISTER: 'Mở shop',
  CHANGE: 'Đổi thông tin',
};

export const USER_STATUS: Record<UserStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Hoạt động', tone: 'success' },
  UNVERIFIED: { label: 'Chưa xác minh', tone: 'neutral' },
  LOCKED: { label: 'Bị khóa', tone: 'danger' },
};

/** Số giờ từ một thời điểm tới giờ */
export const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;

/** Thời gian đã chờ: dưới 48 giờ ghi theo giờ ("26 giờ") để admin thấy rõ mốc 24 giờ */
export function waited(iso: string): string {
  const h = hoursSince(iso);
  if (h >= 1 && h < 48) return `${Math.floor(h)} giờ`;
  return elapsed(iso);
}

/** Mã rút gọn: 8 ký tự cuối, ví dụ "#1a2b3c4d" */
export const shortId = (id: string) => `#${id.replace(/-/g, '').slice(-8)}`;

/** Tên bộ quyền quản trị (giống apps/web/src/components/layout/admin-layout.tsx) */
export const PERMISSION_LABELS: Record<Permission, string> = {
  MODERATION: 'Kiểm duyệt',
  SUPPORT: 'Hỗ trợ',
  FINANCE: 'Tài chính / rủi ro',
  SYSTEM: 'Hệ thống',
};

/** Việc mỗi bộ quyền được làm */
export const PERMISSION_HINTS: Record<Permission, string> = {
  MODERATION: 'Duyệt shop, xử lý vi phạm',
  SUPPORT: 'Tra cứu đơn, hỗ trợ trả hàng',
  FINANCE: 'Đối soát, hoàn tiền, duyệt rút tiền',
  SYSTEM: 'Người dùng, bộ quyền, nhật ký',
};
