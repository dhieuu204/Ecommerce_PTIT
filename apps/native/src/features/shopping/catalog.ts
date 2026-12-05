/**
 * Dữ liệu xem hàng dùng chung của khu mua hàng: cây danh mục, tìm sản phẩm (GET /products),
 * nhãn sắp xếp, khoảng giá, sản phẩm vừa xem. Giống apps/web/src/hooks/use-catalog.ts và
 * components/catalog/browse-query.ts.
 */
import { useQuery } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { API, api } from '@/lib/api';
import type { CategoryNode, ProductCardData, ProductSort } from '@/lib/catalog-types';
import { usePagedList } from '@/lib/paging';

/** Mở trang chi tiết sản phẩm */
export function openProduct(id: string) {
  router.push({ pathname: '/product/[id]', params: { id } });
}

export const CATEGORIES_KEY = ['shopping', 'categories'] as const;

/** Khóa chi tiết sản phẩm (GET /products/:id). Làm mới mọi sản phẩm: invalidate PRODUCT_KEY */
export const PRODUCT_KEY = ['shopping', 'product'] as const;
/**
 * Chi tiết một sản phẩm theo người xem: máy chủ trả `liked` của người đang đăng nhập nên khóa có mã người dùng,
 * đổi tài khoản là tải bản đúng người.
 */
export const productKey = (id: string, userId: string | null) =>
  [...PRODUCT_KEY, id, userId ?? 'guest'] as const;

/** Cây danh mục công khai (GET /categories) */
export function useCategories() {
  return useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: () => api<CategoryNode[]>(`${API.market}/categories`),
    staleTime: 5 * 60_000,
  });
}

/** Tìm danh mục theo slug trong cây: trả cấp 1 và (nếu là cấp 2) mục con */
export function findCategory(
  tree: CategoryNode[] | undefined,
  slug: string,
): { parent: CategoryNode; child: CategoryNode | null } | null {
  for (const parent of tree ?? []) {
    if (parent.slug === slug) return { parent, child: null };
    const child = parent.children?.find((c) => c.slug === slug);
    if (child) return { parent, child };
  }
  return null;
}

export interface ProductSearchParams {
  q?: string;
  categoryId?: string;
  shopId?: string;
  minPrice?: number;
  maxPrice?: number;
  /** Sao trung bình từ số này trở lên (1–5) */
  minRating?: number;
  sort?: ProductSort;
}

/** Danh sách sản phẩm đang bán, tải thêm khi cuộn (GET /products) */
export function useProductList(params: ProductSearchParams, enabled = true) {
  return usePagedList<ProductCardData>(
    ['shopping', 'products'],
    `${API.market}/products`,
    { ...params },
    { pageSize: 20, enabled },
  );
}

/** Một khối sản phẩm cố định số lượng (trang chủ, hàng gợi ý) */
export function useProductRow(params: ProductSearchParams, pageSize = 10) {
  return useQuery({
    queryKey: ['shopping', 'product-row', params, pageSize],
    queryFn: () =>
      api<{ items: ProductCardData[]; total: number }>(`${API.market}/products`, {
        query: { ...params, pageSize },
      }),
  });
}

export const SORT_LABELS: Record<ProductSort, string> = {
  relevance: 'Liên quan',
  newest: 'Mới nhất',
  best_selling: 'Bán chạy',
  price_asc: 'Giá thấp → cao',
  price_desc: 'Giá cao → thấp',
  rating: 'Đánh giá cao',
};

/** Các mức sắp xếp của trang danh mục, tìm kiếm, shop (có từ khóa thì thêm "Liên quan" ở đầu) */
export const BROWSE_SORTS: ProductSort[] = [
  'newest',
  'best_selling',
  'rating',
  'price_asc',
  'price_desc',
];

export const PRICE_PRESETS: Array<{ label: string; min?: number; max?: number }> = [
  { label: 'Dưới 1 triệu', max: 1_000_000 },
  { label: '1–5 triệu', min: 1_000_000, max: 5_000_000 },
  { label: '5–15 triệu', min: 5_000_000, max: 15_000_000 },
  { label: 'Trên 15 triệu', min: 15_000_000 },
];

/** Phần trăm giảm so với giá gốc (0 nếu không giảm) */
export function discountPercent(price: number, originalPrice: number | null | undefined): number {
  if (!originalPrice || originalPrice <= price) return 0;
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

/** Số đã bán gọn: 1234 → "1,2k" */
export function formatSold(n: number): string {
  if (n < 1000) return String(n);
  return `${(Math.round(n / 100) / 10).toString().replace('.', ',')}k`;
}

/** Sao trung bình: 4.5 → "4,5" */
export const formatRating = (n: number) => n.toFixed(1).replace('.', ',');

// ----- Sản phẩm vừa xem (lưu trên máy, gửi kèm khi lấy gợi ý trang chủ) -----

const RECENT_KEY = 'hk-recently-viewed';
const RECENT_MAX = 20;
let recent: string[] = [];
let recentRaw = '';
let recentLoaded = false;
const recentListeners = new Set<() => void>();

function emitRecent() {
  recentRaw = recent.join(',');
  recentListeners.forEach((l) => l());
}

async function loadRecent() {
  if (recentLoaded) return;
  recentLoaded = true;
  try {
    const raw = await SecureStore.getItemAsync(RECENT_KEY);
    if (raw) {
      recent = raw
        .split(',')
        .filter((x) => /^[0-9a-f-]{36}$/.test(x))
        .slice(0, RECENT_MAX);
      emitRecent();
    }
  } catch {
    // không đọc được: bắt đầu danh sách mới
  }
}

function saveRecent() {
  emitRecent();
  void SecureStore.setItemAsync(RECENT_KEY, recent.join(',')).catch(() => undefined);
}

export function addRecentlyViewed(id: string) {
  void loadRecent().then(() => {
    recent = [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
    saveRecent();
  });
}

export function clearRecentlyViewed() {
  recent = [];
  saveRecent();
}

/** Mã sản phẩm vừa xem, tự cập nhật khi xem thêm */
export function useRecentlyViewedIds(): string[] {
  void loadRecent();
  const raw = useSyncExternalStore(
    (l) => {
      recentListeners.add(l);
      return () => {
        recentListeners.delete(l);
      };
    },
    () => recentRaw,
  );
  return raw ? raw.split(',') : [];
}
