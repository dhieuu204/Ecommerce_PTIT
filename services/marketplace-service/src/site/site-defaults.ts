import type { AssistantDto, BrandDto, ContactDto, FooterDto, ThemeDto } from './dto/site.dto';

export interface SiteContents {
  brand: { name: string; logoUrl: string | null };
  contact: {
    hotline: string | null;
    email: string | null;
    address: string | null;
    hours: string | null;
    socials: Array<{ label: string; url: string }>;
  };
  footer: { columns: Array<{ title: string; items: Array<{ label: string; link: string }> }> };
  theme: { primary: string };
  /** Tên trợ lý AI và câu hỏi gợi ý (chung và khi đang xem một sản phẩm) */
  assistant: { name: string; samples: string[]; productSamples: string[] };
}

export type SiteKey = keyof SiteContents;
export const SITE_KEYS: SiteKey[] = ['brand', 'contact', 'footer', 'theme', 'assistant'];
export type SiteDto = BrandDto | ContactDto | FooterDto | ThemeDto | AssistantDto;

/** Thông tin sàn khi admin chưa đặt */
export const SITE_DEFAULTS: SiteContents = {
  brand: { name: 'HK Shop', logoUrl: null },
  contact: { hotline: null, email: null, address: null, hours: null, socials: [] },
  footer: {
    columns: [
      {
        title: 'Về sàn',
        items: [
          { label: 'Giới thiệu', link: '/trang/gioi-thieu' },
          { label: 'Điều khoản sử dụng', link: '/trang/dieu-khoan-su-dung' },
          { label: 'Chính sách bảo mật', link: '/trang/chinh-sach-bao-mat' },
          { label: 'Tất cả gian hàng', link: '/gian-hang' },
        ],
      },
      {
        title: 'Hỗ trợ khách hàng',
        items: [
          { label: 'Tài khoản của tôi', link: '/tai-khoan/ho-so' },
          { label: 'Đơn mua', link: '/tai-khoan/don-mua' },
          { label: 'Giỏ hàng', link: '/gio-hang' },
          { label: 'Kho voucher', link: '/tai-khoan/kho-voucher' },
        ],
      },
      {
        title: 'Chính sách',
        items: [
          { label: 'Thanh toán', link: '/trang/thanh-toan' },
          { label: 'Vận chuyển', link: '/trang/van-chuyen' },
          { label: 'Trả hàng và hoàn tiền', link: '/trang/tra-hang-hoan-tien' },
        ],
      },
      {
        title: 'Dành cho người bán',
        items: [
          { label: 'Đăng ký mở shop', link: '/tai-khoan/shop' },
          { label: 'Kênh người bán', link: '/kenh-nguoi-ban' },
          { label: 'Quy định người bán', link: '/trang/quy-dinh-nguoi-ban' },
        ],
      },
    ],
  },
  theme: { primary: '#ee4d2d' },
  assistant: {
    name: 'Trợ lý HK',
    samples: [
      'Điện thoại dưới 10 triệu chụp ảnh đẹp',
      'Laptop cho sinh viên IT tầm 20 triệu',
      'Tai nghe chống ồn nào đáng mua?',
      'Đơn hàng của tôi tới đâu rồi?',
    ],
    productSamples: [
      'Máy này có đáng mua không?',
      'Máy này có những phiên bản nào?',
      'Shop nào bán máy này rẻ nhất?',
      'Có máy nào tương tự mà rẻ hơn không?',
    ],
  },
};

/** Độ tương phản giữa một màu và chữ trắng (WCAG); chữ trên nền màu chủ đạo là chữ trắng */
export function contrastWithWhite(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return 1.05 / (luminance + 0.05);
}

/** Dưới mức này chữ trắng trên nút khó đọc */
export const MIN_CONTRAST = 3;
