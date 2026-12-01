import type { ProductCardData, ProductSort, ShopSummary } from './catalog-types';

export type SectionType =
  | 'HERO'
  | 'VOUCHERS'
  | 'CATEGORIES'
  | 'SHOPS'
  | 'FEATURED_SHOPS'
  | 'FLASH_SALE'
  | 'SPOTLIGHT'
  | 'PRODUCTS'
  | 'PROMO_PRODUCTS'
  | 'IMAGES'
  | 'TEXT';

export interface SectionImage {
  imageUrl: string;
  alt: string;
  link: string;
}

/** Cấu hình của một khối; mỗi loại dùng một phần các trường */
export interface SectionConfig {
  shopIds?: string[];
  limit?: number;
  productId?: string | null;
  productIds?: string[];
  categoryId?: string | null;
  sort?: ProductSort;
  rows?: 1 | 2;
  imageUrl?: string | null;
  heading?: string | null;
  text?: string | null;
  link?: string | null;
  images?: SectionImage[];
  content?: string;
}

/** Khối đang hiện trên trang chủ (GET /home-sections) */
export interface PublicSection {
  key: string;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  products?: ProductCardData[];
  shops?: ShopSummary[];
}

/** Khối ở trang admin; `id` trống là khối của bố cục mặc định */
export interface AdminSection {
  id: string | null;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  hidden: boolean;
}

/** Tên và công dụng từng loại khối; `titled`: có tiêu đề; `single`: mỗi trang chỉ một khối */
export const SECTION_INFO: Record<
  SectionType,
  { label: string; text: string; titled: boolean; single: boolean; editable: boolean }
> = {
  HERO: {
    label: 'Banner đầu trang',
    text: 'Banner trượt và 2 ô nhỏ, ảnh đặt ở trang Banner.',
    titled: false,
    single: true,
    editable: false,
  },
  VOUCHERS: {
    label: 'Mã giảm giá',
    text: 'Voucher sàn và voucher của các shop bán chạy.',
    titled: true,
    single: true,
    editable: true,
  },
  CATEGORIES: {
    label: 'Ô danh mục',
    text: 'Các danh mục cấp 1 đang hiện, theo thứ tự ở trang Danh mục.',
    titled: true,
    single: true,
    editable: true,
  },
  SHOPS: {
    label: 'Dải gian hàng',
    text: 'Shop bán chạy, hoặc các shop bạn tự chọn.',
    titled: true,
    single: false,
    editable: true,
  },
  FEATURED_SHOPS: {
    label: 'Shop nổi bật',
    text: '3 shop bán chạy nhất kèm hàng của shop.',
    titled: true,
    single: true,
    editable: true,
  },
  FLASH_SALE: {
    label: 'Flash Sale',
    text: 'Khung giờ đang chạy và sắp tới.',
    titled: false,
    single: true,
    editable: false,
  },
  SPOTLIGHT: {
    label: 'Sản phẩm tiêu điểm',
    text: 'Một sản phẩm ảnh lớn, bạn chọn hoặc để tự lấy hàng bán chạy.',
    titled: false,
    single: true,
    editable: true,
  },
  PRODUCTS: {
    label: 'Hàng sản phẩm',
    text: 'Theo danh mục và cách sắp xếp, hoặc các sản phẩm bạn tự chọn.',
    titled: true,
    single: false,
    editable: true,
  },
  PROMO_PRODUCTS: {
    label: 'Ô quảng cáo kèm sản phẩm',
    text: 'Một ô ảnh lớn và 4 sản phẩm.',
    titled: true,
    single: false,
    editable: true,
  },
  IMAGES: {
    label: 'Ảnh quảng cáo',
    text: '1 đến 4 ảnh có link.',
    titled: true,
    single: false,
    editable: true,
  },
  TEXT: {
    label: 'Đoạn chữ',
    text: 'Chữ định dạng đơn giản: tiêu đề, danh sách, link.',
    titled: true,
    single: false,
    editable: true,
  },
};
