import type { BrandDto, ContactDto, FooterDto, ThemeDto } from './dto/site.dto';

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
}

export type SiteKey = keyof SiteContents;
export const SITE_KEYS: SiteKey[] = ['brand', 'contact', 'footer', 'theme'];
export type SiteDto = BrandDto | ContactDto | FooterDto | ThemeDto;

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
          { label: 'Quên mật khẩu', link: '/quen-mat-khau' },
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
