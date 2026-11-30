import { useQuery } from '@tanstack/react-query';
import { API, api } from '@/lib/api';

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

/** Banner ở trang admin (GET /admin/banners) */
export interface AdminBanner extends BannerData {
  sort: number;
  hidden: boolean;
  createdAt: string;
}

export const BANNERS_KEY = ['banners'] as const;

/** Banner trang chủ do admin đổi (ADM-03). Lỗi mạng thì không thử lại lâu: trang chủ dùng ảnh có sẵn */
export function useBanners() {
  return useQuery({
    queryKey: BANNERS_KEY,
    queryFn: () => api<BannerData[]>(`${API.market}/banners`),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
