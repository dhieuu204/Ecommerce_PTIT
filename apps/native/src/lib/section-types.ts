/**
 * Khối trang chủ do admin xếp (ADM-04), khối trang shop do shop xếp (SHP-08) và banner (ADM-03), phần công khai của apps/web/src/lib/section-types.ts
 * và hooks/use-banners.ts.
 */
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
  /** Trang trong sàn, ví dụ /danh-muc/laptop (máy chủ chỉ nhận đường dẫn trong sàn) */
  link: string;
}

/** Cấu hình của một khối; mỗi loại dùng một phần các trường */
export interface SectionConfig {
  /** Dải gian hàng: các shop admin chọn (trống = shop bán chạy) */
  shopIds?: string[];
  limit?: number;
  /** Sản phẩm tiêu điểm admin chọn (null = tự lấy hàng bán chạy có nhiều màu) */
  productId?: string | null;
  productIds?: string[];
  categoryId?: string | null;
  sort?: ProductSort;
  rows?: 1 | 2;
  /** Trang shop: nhóm hàng của shop, hoặc hàng ghim (SHP-08) */
  groupId?: string | null;
  pinned?: boolean;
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

/** Một khối trong trình dựng trang (GET /shops/me/sections); id null = khối của bố cục mặc định */
export interface AdminSection {
  id: string | null;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  hidden: boolean;
}

export interface SectionInfo {
  label: string;
  text: string;
  /** Có ô tiêu đề */
  titled: boolean;
  /** Mỗi trang chỉ một khối loại này */
  single: boolean;
  /** Có cấu hình để sửa */
  editable: boolean;
}

/** Các loại khối của trang shop (SHP-08), như SHOP_SECTION_INFO của web */
export const SHOP_SECTION_INFO: Partial<Record<SectionType, SectionInfo>> = {
  VOUCHERS: {
    label: 'Mã giảm giá',
    text: 'Voucher đang chạy của shop.',
    titled: false,
    single: true,
    editable: false,
  },
  CATEGORIES: {
    label: 'Danh mục của shop',
    text: 'Các danh mục và nhóm hàng shop đang bán.',
    titled: false,
    single: true,
    editable: false,
  },
  PRODUCTS: {
    label: 'Hàng sản phẩm',
    text: 'Theo danh mục, hàng ghim, nhóm hàng hoặc tự chọn.',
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

/** Chỗ hiện banner trên trang chủ */
export type BannerSlot = 'HERO' | 'SIDE' | 'LAPTOP';

/** Banner đang hiện (GET /banners) */
export interface BannerData {
  id: string;
  slot: BannerSlot;
  imageUrl: string;
  alt: string;
  link: string;
}
