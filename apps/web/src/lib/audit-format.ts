/**
 * Hiện phần "trước → sau" của nhật ký thao tác bằng chữ tiếng Việt (QT-25): tên trường, trạng thái, số tiền, ngày giờ,
 * có/không. Trường chưa có tên ở đây thì hiện mã gốc.
 */
export const FIELD_LABELS: Record<string, string> = {
  // Tài khoản
  permissions: 'Bộ quyền',
  status: 'Trạng thái',
  lockReason: 'Lý do khóa',
  email: 'Email',
  // Cấu hình chính sách
  value: 'Giá trị',
  version: 'Phiên bản',
  // Shop
  name: 'Tên',
  description: 'Mô tả',
  logoUrl: 'Logo',
  coverUrl: 'Ảnh bìa',
  phone: 'Số điện thoại',
  pickupAddress: 'Địa chỉ lấy hàng',
  pickupStreet: 'Số nhà, đường',
  pickupProvinceId: 'Mã tỉnh',
  pickupDistrictId: 'Mã quận/huyện',
  pickupWardCode: 'Mã phường/xã',
  codEnabled: 'Nhận COD',
  official: 'Nhãn Chính hãng',
  officialAt: 'Ngày gắn nhãn',
  suspended: 'Đình chỉ',
  // Đơn, tiền, đối soát
  order: 'Đơn hàng',
  paymentStatus: 'Thanh toán',
  amount: 'Số tiền',
  refund: 'Tiền hoàn',
  refundAmount: 'Tiền hoàn',
  buyerRefund: 'Hoàn thêm cho người mua',
  sellerChange: 'Cộng/trừ ví người bán',
  platformCovers: 'Sàn chịu',
  wholeOrder: 'Cả đơn',
  decision: 'Quyết định',
  stage: 'Giai đoạn',
  kind: 'Loại',
  transferCode: 'Mã chuyển khoản',
  resolution: 'Cách xử lý',
  reconcileStatus: 'Trạng thái đối soát',
  fileName: 'Tên file',
  totalRows: 'Số dòng',
  ghnCode: 'Mã vận đơn GHN',
  codAmount: 'Tiền COD theo GHN',
  expectedCod: 'Tiền COD theo sàn',
  // Nội dung sàn
  title: 'Tiêu đề',
  slug: 'Đường dẫn',
  content: 'Nội dung',
  hidden: 'Ẩn',
  sort: 'Thứ tự',
  slot: 'Vị trí',
  imageUrl: 'Ảnh',
  alt: 'Mô tả ảnh',
  link: 'Liên kết',
  icon: 'Biểu tượng',
  parentId: 'Danh mục cha',
  specTemplate: 'Mẫu thông số',
  priceRanges: 'Khoảng giá',
  keywords: 'Từ khóa',
  type: 'Loại khối',
  items: 'Danh sách',
  sections: 'Các khối',
  schedules: 'Khung giờ',
  removed: 'Đã gỡ',
  hotline: 'Hotline',
  address: 'Địa chỉ',
  hours: 'Giờ làm việc',
  socials: 'Mạng xã hội',
  columns: 'Cột chân trang',
  primary: 'Màu chủ đạo',
  samples: 'Câu hỏi gợi ý',
  productSamples: 'Câu hỏi gợi ý khi xem sản phẩm',
  // Voucher
  code: 'Mã',
  discountType: 'Kiểu giảm',
  maxDiscount: 'Giảm tối đa',
  minOrder: 'Đơn tối thiểu',
  startAt: 'Bắt đầu',
  endAt: 'Kết thúc',
  quantity: 'Số lượt',
  perUserLimit: 'Lượt mỗi người',
  usedCount: 'Đã dùng',
  // Thông báo gửi nhóm, hàng đợi
  audience: 'Người nhận',
  recipients: 'Số người nhận',
  read: 'Đã đọc',
  recalled: 'Đã thu hồi',
  replayed: 'Số tin gửi lại',
};

export const STATUS_WORDS: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Bị khóa',
  UNVERIFIED: 'Chưa xác minh',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  SUSPENDED: 'Đình chỉ',
  CANCELLED: 'Đã hủy',
  INCIDENT: 'Sự cố',
  INCIDENT_RESOLVED: 'Đã xử lý sự cố',
  REFUNDING: 'Đang hoàn tiền',
  UNPAID: 'Chưa thanh toán',
  PAID: 'Đã trả tiền',
  COD: 'Trả khi nhận hàng',
  FAILED: 'Thất bại',
  MANUAL_DONE: 'Đã hoàn tay',
  MATCHED: 'Khớp',
  MISMATCH: 'Lệch',
  RESOLVED: 'Đã xử lý',
  DISMISSED: 'Bỏ qua',
};

const STATUS_KEYS = new Set(['status', 'paymentStatus', 'reconcileStatus']);
const MONEY_KEYS = new Set([
  'amount',
  'refund',
  'refundAmount',
  'buyerRefund',
  'sellerChange',
  'codAmount',
  'expectedCod',
  'maxDiscount',
  'minOrder',
]);
const DISCOUNT_TYPES: Record<string, string> = { AMOUNT: 'Giảm số tiền', PERCENT: 'Giảm theo %' };
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key;

/**
 * Giá trị một trường để hiện ra. `fmt.date`: hiện ngày giờ (giờ Việt Nam); `fmt.permission`: tên bộ quyền.
 * Truyền vào để file này không phải import gì (chạy được trong test của node).
 */
export function auditValue(
  key: string,
  v: unknown,
  fmt: { date: (iso: string) => string; permission?: (p: string) => string },
): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (key === 'permissions' && Array.isArray(v)) {
    return v.length
      ? v.map((p) => fmt.permission?.(String(p)) ?? String(p)).join(', ')
      : '(không có)';
  }
  if (typeof v === 'number' && MONEY_KEYS.has(key)) return `${v.toLocaleString('vi-VN')}đ`;
  if (typeof v === 'string') {
    if (STATUS_KEYS.has(key)) return STATUS_WORDS[v] ?? v;
    if (key === 'discountType') return DISCOUNT_TYPES[v] ?? v;
    if (ISO_TIME.test(v)) return fmt.date(v);
    return v;
  }
  if (Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')) {
    return v.length ? v.join(', ') : '(trống)';
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
