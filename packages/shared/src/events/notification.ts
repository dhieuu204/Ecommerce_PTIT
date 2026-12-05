/** Sự kiện thông báo (P6, MSG-02; bộ đầy đủ: docs/phan-tich/26-quyet-dinh-thong-bao-day-du.md). */
import type { Permission } from '../auth';

/**
 * Nhóm email người dùng tự bật/tắt (tài liệu 26): đơn mua, bán hàng, cộng tác viên, quản trị.
 * Thư bảo mật (mã xác minh, đặt lại mật khẩu, đổi email) không thuộc nhóm nào, luôn gửi.
 */
export const NOTIFICATION_GROUPS = ['BUYER', 'SELLER', 'AFFILIATE', 'ADMIN'] as const;
export type NotificationGroup = (typeof NOTIFICATION_GROUPS)[number];

/**
 * marketplace-service → marketplace-service và user-service: vừa tạo một thông báo cho một người.
 * - marketplace nhận lại để đẩy thông báo tới trình duyệt qua Socket.IO (sau khi dữ liệu đã lưu).
 * - user-service gửi email khi `email` = true (user-service giữ địa chỉ email và hộp thư gửi).
 */
export const NOTIFICATION_CREATED = 'notification.created';
export interface NotificationCreatedPayload {
  notificationId: string;
  userId: string;
  /** Loại thông báo, ví dụ ORDER_DELIVERED (danh sách ở docs/phan-tich/13-quyet-dinh-p6.md) */
  type: string;
  title: string;
  content: string;
  /** Đường dẫn trên web, ví dụ /tai-khoan/don-mua/<id>; trống = không có trang để mở */
  link: string | null;
  /** Gửi thêm email (việc quan trọng) */
  email: boolean;
  /** Nhóm email (tài liệu 26); tin cũ không có trường này thì coi như không thuộc nhóm nào */
  group?: NotificationGroup;
  createdAt: string;
}

/**
 * approval, payment, marketplace và gói chung (hàng lỗi .dlq) → user-service (tài liệu 26): có việc chờ admin.
 * user-service gửi mỗi admin đang hoạt động có ít nhất một bộ quyền trong `permissions` một email.
 */
export const ADMIN_ALERT_CREATED = 'admin_alert.created';
export interface AdminAlertCreatedPayload {
  /** Mã việc, để đọc log (ví dụ mã hồ sơ duyệt) */
  ref: string;
  /** Admin có ít nhất một bộ quyền này thì nhận */
  permissions: Permission[];
  title: string;
  content: string;
  /** Trang quản trị mở khi bấm, ví dụ /quan-tri/duyet-don/<id> */
  link: string;
}
