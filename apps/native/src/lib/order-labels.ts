/** Nhãn dùng chung cho đơn hàng ở cả 3 khu (mua hàng, Kênh người bán, quản trị) */
import type { CancelActor, ShippingFeeSource } from './order-types';

/** Ai hủy đơn / ai thực hiện bước trong lịch sử */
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
