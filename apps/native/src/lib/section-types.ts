/**
 * Khối trang chủ do admin xếp (ADM-04) và banner (ADM-03), phần công khai của apps/web/src/lib/section-types.ts
 * và hooks/use-banners.ts.
 */
import type { ProductCardData, ProductSort } from './catalog-types';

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
  limit?: number;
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
}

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
