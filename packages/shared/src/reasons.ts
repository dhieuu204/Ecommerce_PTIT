/**
 * Danh sách lý do admin sửa được trên web (ADM-07): người dùng và admin chọn khi hủy đơn, trả hàng, báo cáo,
 * từ chối. marketplace-service giữ danh sách (site_contents, khóa `reasons`); nhóm nào admin chưa sửa thì dùng
 * mặc định ở đây. Phiếu đã gửi lưu luôn chữ của lý do nên sửa danh sách không làm đổi phiếu cũ.
 */

/** Một lý do. `code` không đổi khi sửa chữ */
export interface ReasonItem {
  code: string;
  label: string;
  /** Dòng giải thích dưới lý do (nhóm REPORT) */
  hint?: string;
  /** Nhóm RETURN: ITEM = lỗi của hàng, SHOP = lỗi của shop (không nhận đổi ý, quyết định P5 số 1) */
  kind?: ReasonKind;
}

export const REASON_KINDS = ['ITEM', 'SHOP'] as const;
export type ReasonKind = (typeof REASON_KINDS)[number];

export interface ReasonGroupInfo {
  label: string;
  /** Ai chọn lý do này */
  usedBy: 'BUYER' | 'SELLER' | 'ADMIN';
  /** hint: có dòng giải thích; kind: phải chọn lỗi hàng hay lỗi shop */
  fields: ReadonlyArray<'hint' | 'kind'>;
  defaults: ReasonItem[];
}

export type ReasonGroup =
  | 'BUYER_CANCEL'
  | 'SELLER_CANCEL'
  | 'DECLINE_CANCEL'
  | 'RETURN'
  | 'REPORT'
  | 'ADMIN_CANCEL'
  | 'SHOP_REJECT'
  | 'SHOP_SUSPEND'
  | 'PRODUCT_REMOVE'
  | 'REVIEW_REMOVE'
  | 'FLASH_REMOVE'
  | 'ORDER_REJECT'
  | 'AFFILIATE_REJECT'
  | 'AFFILIATE_SUSPEND'
  | 'WITHDRAWAL_REJECT'
  | 'ADJUSTMENT_REJECT';

const text = (...labels: string[]): ReasonItem[] =>
  labels.map((label, i) => ({ code: `D${i + 1}`, label }));

const group = (
  label: string,
  usedBy: ReasonGroupInfo['usedBy'],
  defaults: ReasonItem[],
  fields: ReasonGroupInfo['fields'] = [],
): ReasonGroupInfo => ({ label, usedBy, fields, defaults });

export const REASON_GROUPS: Record<ReasonGroup, ReasonGroupInfo> = {
  BUYER_CANCEL: group(
    'Người mua hủy đơn',
    'BUYER',
    text(
      'Muốn đổi địa chỉ nhận hàng',
      'Muốn đổi sản phẩm hoặc phân loại',
      'Tìm thấy chỗ khác giá tốt hơn',
      'Đổi ý, không muốn mua nữa',
    ),
  ),
  SELLER_CANCEL: group(
    'Shop hủy đơn',
    'SELLER',
    text('Hết hàng', 'Sai giá sản phẩm', 'Không liên lạc được người mua'),
  ),
  DECLINE_CANCEL: group(
    'Shop từ chối yêu cầu hủy',
    'SELLER',
    text('Đơn đã đóng gói, chuẩn bị giao', 'Đã liên hệ, người mua đồng ý nhận'),
  ),
  RETURN: group(
    'Trả hàng',
    'BUYER',
    [
      { code: 'DEFECTIVE', label: 'Hàng lỗi, không hoạt động', kind: 'ITEM' },
      { code: 'DAMAGED', label: 'Hàng bị hư hỏng, bể vỡ', kind: 'ITEM' },
      { code: 'WRONG_ITEM', label: 'Giao sai mẫu, màu, size', kind: 'SHOP' },
      { code: 'MISSING', label: 'Thiếu hàng, thiếu phụ kiện', kind: 'SHOP' },
      { code: 'NOT_AS_DESCRIBED', label: 'Không đúng mô tả', kind: 'SHOP' },
      { code: 'COUNTERFEIT', label: 'Hàng giả, hàng nhái', kind: 'SHOP' },
    ],
    ['kind'],
  ),
  REPORT: group(
    'Báo cáo vi phạm',
    'BUYER',
    [
      {
        code: 'COUNTERFEIT',
        label: 'Hàng giả, hàng nhái',
        hint: 'Giả nhãn hiệu, nhái thương hiệu',
      },
      { code: 'PROHIBITED', label: 'Hàng cấm', hint: 'Hàng pháp luật cấm hoặc sàn không cho bán' },
      { code: 'SCAM', label: 'Lừa đảo', hint: 'Lấy tiền không giao, dụ chuyển khoản ngoài sàn' },
      {
        code: 'WRONG_INFO',
        label: 'Thông tin sai sự thật',
        hint: 'Mô tả, xuất xứ, công dụng không đúng',
      },
      {
        code: 'OFFENSIVE',
        label: 'Nội dung phản cảm',
        hint: 'Hình ảnh, lời lẽ khiếm nhã, xúc phạm',
      },
      { code: 'OTHER', label: 'Lý do khác', hint: 'Vi phạm khác, bạn mô tả rõ bên dưới' },
    ],
    ['hint'],
  ),
  ADMIN_CANCEL: group(
    'Admin hủy đơn',
    'ADMIN',
    text(
      'Người mua nhờ hủy qua tổng đài',
      'Shop báo không giao được',
      'Đơn có dấu hiệu bất thường',
    ),
  ),
  SHOP_REJECT: group(
    'Từ chối hồ sơ shop',
    'ADMIN',
    text(
      'Logo không rõ hoặc không phù hợp',
      'Sai tên chủ tài khoản',
      'Thiếu thông tin mô tả shop',
      'Địa chỉ lấy hàng chưa rõ ràng',
      'Tên shop không phù hợp',
    ),
  ),
  SHOP_SUSPEND: group(
    'Đình chỉ shop',
    'ADMIN',
    text(
      'Bán hàng giả, hàng nhái',
      'Thông tin sản phẩm sai sự thật',
      'Nhiều khiếu nại của người mua chưa xử lý',
    ),
  ),
  PRODUCT_REMOVE: group(
    'Gỡ sản phẩm',
    'ADMIN',
    text(
      'Hàng giả, hàng nhái',
      'Hàng không được bán trên sàn',
      'Thông tin sản phẩm sai sự thật',
      'Hình ảnh hoặc mô tả phản cảm',
    ),
  ),
  REVIEW_REMOVE: group(
    'Gỡ đánh giá',
    'ADMIN',
    text(
      'Lời lẽ xúc phạm, thô tục',
      'Quảng cáo hoặc dẫn link ra ngoài sàn',
      'Lộ thông tin cá nhân của người khác',
      'Nội dung không liên quan tới sản phẩm',
    ),
  ),
  FLASH_REMOVE: group(
    'Gỡ hàng khỏi Flash Sale',
    'ADMIN',
    text(
      'Nâng giá trước khi giảm',
      'Giá Flash đăng ký nhầm',
      'Sản phẩm không phù hợp chương trình',
    ),
  ),
  ORDER_REJECT: group(
    'Từ chối đơn lớn',
    'ADMIN',
    text(
      'Thông tin người nhận bất thường',
      'Nghi ngờ gian lận thanh toán',
      'Số lượng mua bất thường',
    ),
  ),
  AFFILIATE_REJECT: group(
    'Từ chối hồ sơ cộng tác viên',
    'ADMIN',
    text(
      'Kênh bán hàng không mở được hoặc không có nội dung',
      'Tên hiển thị không phù hợp',
      'Thông tin liên hệ chưa đúng',
    ),
  ),
  AFFILIATE_SUSPEND: group(
    'Khóa cộng tác viên',
    'ADMIN',
    text(
      'Spam link ở nơi không được phép',
      'Quảng cáo sai sự thật về sản phẩm',
      'Có dấu hiệu tự đặt đơn ảo',
    ),
  ),
  WITHDRAWAL_REJECT: group(
    'Từ chối rút tiền',
    'ADMIN',
    text('Cần đối soát thêm các đơn gần đây', 'Tài khoản nhận chưa khớp tên người nhận'),
  ),
  ADJUSTMENT_REJECT: group(
    'Từ chối điều chỉnh ví',
    'ADMIN',
    text('Chưa đủ căn cứ', 'Số tiền chưa đúng'),
  ),
};

export const REASON_GROUP_KEYS = Object.keys(REASON_GROUPS) as ReasonGroup[];

/** Danh sách lý do đang dùng của mọi nhóm */
export type ReasonLists = Record<ReasonGroup, ReasonItem[]>;
