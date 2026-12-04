/**
 * Giới hạn của form sản phẩm và voucher để báo lỗi ngay (backend vẫn tự kiểm). Các số lấy từ cấu hình của
 * marketplace-service khi mở app (hooks/use-public-config.ts); giá trị ở đây chỉ dùng lúc chưa tải xong.
 */

export const PRODUCT_LIMITS = {
  nameMin: 5,
  nameMax: 120,
  descriptionMin: 20,
  descriptionMax: 5000,
  /** Ảnh chung tối đa */
  maxImages: 9,
  imageMaxMb: 5,
  /** Số nhóm phân loại tối đa (cố định 2 theo quyết định P2) */
  maxGroups: 2,
  /** Lựa chọn tối đa mỗi nhóm */
  maxOptions: 10,
  optionMax: 30,
  priceMin: 1_000,
  priceMax: 500_000_000,
  weightMax: 30_000,
  stockMax: 999_999,
  /** Ngưỡng "sắp hết hàng" trên danh sách sản phẩm */
  lowStock: 5,
  voucherMaxDays: 180,
};

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
