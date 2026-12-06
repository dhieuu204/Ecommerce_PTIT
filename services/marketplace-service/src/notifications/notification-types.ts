import type { NotificationGroup } from '@san/shared';
import type { NotificationArea } from '../../generated/prisma';

/**
 * Các loại thông báo (MSG-02). Mỗi loại biết có gửi thêm email hay không (việc quan trọng, quyết định P6 số 4)
 * và thuộc nhóm email nào (người dùng tự tắt theo nhóm, tài liệu 26). `group: null`: không bao giờ gửi email.
 * Bảng đầy đủ người nhận và lúc gửi: docs/phan-tich/13-quyet-dinh-p6.md mục 3 và 26-quyet-dinh-thong-bao-day-du.md.
 */
type TypeRule = { email: boolean; group: NotificationGroup | null };

export const NOTIFICATION_TYPES = {
  // ----- Người mua: đơn hàng -----
  ORDER_PLACED: { email: true, group: 'BUYER' },
  PAYMENT_SUCCEEDED: { email: true, group: 'BUYER' },
  ORDER_UNDER_REVIEW: { email: false, group: 'BUYER' },
  ORDER_CONFIRMED: { email: false, group: 'BUYER' },
  ORDER_SHIPPING: { email: false, group: 'BUYER' },
  ORDER_DELIVERED: { email: true, group: 'BUYER' },
  ORDER_COMPLETED: { email: false, group: 'BUYER' },
  ORDER_CANCELLED: { email: true, group: 'BUYER' },
  ORDER_FAILED: { email: false, group: 'BUYER' },
  REFUND_DONE: { email: true, group: 'BUYER' },
  // ----- Người mua: trả hàng, đánh giá -----
  RETURN_ACCEPTED: { email: false, group: 'BUYER' },
  RETURN_REJECTED: { email: false, group: 'BUYER' },
  RETURN_CLOSED: { email: false, group: 'BUYER' },
  RETURN_REFUNDING: { email: false, group: 'BUYER' },
  REVIEW_REPLIED: { email: false, group: 'BUYER' },
  REVIEW_REMOVED: { email: false, group: 'BUYER' },
  REVIEW_RESTORED: { email: false, group: 'BUYER' },
  // ----- Seller: đơn, trả hàng, đánh giá -----
  // Đơn mới, xin hủy, trả hàng, khiếu nại gửi thêm email: shop phải xử lý trong hạn (chủ đồ án chốt 06/12/2026)
  SHOP_ORDER_NEW: { email: true, group: 'SELLER' },
  SHOP_ORDER_CANCEL_REQUESTED: { email: true, group: 'SELLER' },
  SHOP_ORDER_CANCELLED: { email: false, group: 'SELLER' },
  SHOP_DELIVERY_FAILED: { email: false, group: 'SELLER' },
  SHOP_RETURN_REQUESTED: { email: true, group: 'SELLER' },
  SHOP_DISPUTE_OPENED: { email: true, group: 'SELLER' },
  SHOP_RETURN_RESULT: { email: false, group: 'SELLER' },
  SHOP_REVIEW_NEW: { email: false, group: 'SELLER' },
  SHOP_LOW_STOCK: { email: false, group: 'SELLER' },
  // ----- Seller: shop, tiền, kiểm duyệt -----
  SHOP_APPROVED: { email: true, group: 'SELLER' },
  SHOP_REJECTED: { email: true, group: 'SELLER' },
  SHOP_SUSPENDED: { email: true, group: 'SELLER' },
  SHOP_RESTORED: { email: true, group: 'SELLER' },
  PRODUCT_REMOVED: { email: true, group: 'SELLER' },
  PRODUCT_RESTORED: { email: false, group: 'SELLER' },
  BRAND_APPROVED: { email: false, group: 'SELLER' },
  BRAND_REJECTED: { email: false, group: 'SELLER' },
  SHOP_FLASH_REMOVED: { email: false, group: 'SELLER' },
  SHOP_EARNING_RELEASED: { email: false, group: 'SELLER' },
  SHOP_WALLET_ADJUSTED: { email: true, group: 'SELLER' },
  // Rút tiền dùng chung cho shop và CTV: nhóm theo chủ ví (Notifier.withdrawal truyền nhóm)
  WITHDRAWAL_APPROVED: { email: false, group: 'SELLER' },
  WITHDRAWAL_REJECTED: { email: true, group: 'SELLER' },
  WITHDRAWAL_PAID: { email: true, group: 'SELLER' },
  WITHDRAWAL_FAILED: { email: true, group: 'SELLER' },
  // ----- Cộng tác viên (P7) -----
  AFFILIATE_APPROVED: { email: true, group: 'AFFILIATE' },
  AFFILIATE_REJECTED: { email: true, group: 'AFFILIATE' },
  AFFILIATE_SUSPENDED: { email: true, group: 'AFFILIATE' },
  AFFILIATE_RESTORED: { email: true, group: 'AFFILIATE' },
  AFFILIATE_ORDER: { email: false, group: 'AFFILIATE' },
  AFFILIATE_COMMISSION_RELEASED: { email: false, group: 'AFFILIATE' },
  AFFILIATE_COMMISSION_REVERSED: { email: false, group: 'AFFILIATE' },
  // ----- Chung: thông báo của sàn, chat (chỉ trong app) -----
  ANNOUNCEMENT: { email: false, group: null },
  CHAT_MESSAGE: { email: false, group: null },
} as const satisfies Record<string, TypeRule>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/** Kết quả duyệt hồ sơ CTV hiện ở khu mua hàng: lúc đó người dùng chưa vào được khu Cộng tác viên */
const AREA_OVERRIDES: Partial<Record<NotificationType, NotificationArea>> = {
  AFFILIATE_APPROVED: 'BUYER',
  AFFILIATE_REJECTED: 'BUYER',
};

/**
 * Khu hiện thông báo (tài liệu 28): chuông khu mua hàng, Kênh người bán hay khu Cộng tác viên. Mặc định theo nhóm
 * của loại; loại không có nhóm (chat, thông báo của sàn) thì người gọi truyền khu, không truyền thì khu mua hàng.
 */
export function notificationArea(type: NotificationType): NotificationArea {
  const override = AREA_OVERRIDES[type];
  if (override) return override;
  const group: NotificationGroup | null = NOTIFICATION_TYPES[type].group;
  return group === 'SELLER' ? 'SELLER' : group === 'AFFILIATE' ? 'AFFILIATE' : 'BUYER';
}
