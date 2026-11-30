/**
 * Giới hạn nhập liệu để giao diện báo trước (backend vẫn tự kiểm). Giá trị ở đây chỉ dùng trong lúc chưa tải
 * xong: mở web là `PublicConfigLoader` (hooks/use-public-config.ts) thay bằng số thật của từng service, nên đổi
 * `.env` của service thì web tự theo, không phải sửa ở đây.
 */
export const LIMITS = {
  // ----- user-service -----
  /** Gửi lại mã sau bao nhiêu giây */
  resendCooldownSeconds: 60,
  /** Mã 6 số hết hạn sau bao nhiêu phút, sai tối đa bao nhiêu lần */
  codeTtlMinutes: 10,
  codeMaxAttempts: 5,
  /** Tối đa bao nhiêu địa chỉ trong sổ */
  maxAddresses: 10,
  // ----- marketplace-service: ảnh (MB) và số ảnh -----
  shopLogoMaxMb: 2,
  shopCoverMaxMb: 3,
  bannerMaxMb: 3,
  returnMaxImages: 6,
  returnImageMaxMb: 5,
  chatImageMaxMb: 5,
  reportMaxImages: 5,
  reportImageMaxMb: 5,
  // ----- payment-service: biên lai, file đối soát COD (MB) -----
  receiptMaxMb: 5,
  codFileMaxMb: 5,
};
