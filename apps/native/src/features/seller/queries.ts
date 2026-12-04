/** Khóa cache và truy vấn dùng chung của Kênh người bán (app native) */
import { useQuery } from '@tanstack/react-query';
import { API, api } from '@/lib/api';
import type { CategoryNode, SellerProduct } from '@/lib/catalog-types';

export const SELLER_PRODUCTS_KEY = ['seller', 'products'] as const;
export const sellerProductKey = (id: string) => ['seller', 'product', id] as const;
export const stockHistoryKey = (id: string) => ['seller', 'stock-history', id] as const;
export const SELLER_ORDERS_KEY = ['seller', 'orders'] as const;
export const SELLER_RETURNS_KEY = ['seller', 'returns'] as const;
export const SELLER_REVIEWS_KEY = ['seller', 'reviews'] as const;
export const SELLER_VOUCHERS_KEY = ['seller', 'vouchers'] as const;
export const SELLER_WALLET_KEY = ['seller', 'wallet'] as const;

export const productPath = (id: string) => `${API.market}/shops/me/products/${id}`;

/** Chi tiết sản phẩm của shop mình (có tồn, lượng đang giữ của từng biến thể) */
export function useSellerProduct(id: string | null | undefined) {
  return useQuery({
    queryKey: sellerProductKey(id ?? ''),
    queryFn: () => api<SellerProduct>(productPath(id!)),
    enabled: !!id,
  });
}

/** Cây danh mục (2 cấp) để chọn danh mục sản phẩm, lọc danh sách */
export function useCategoryTree() {
  return useQuery({
    queryKey: ['seller', 'categories'],
    queryFn: () => api<CategoryNode[]>(`${API.market}/categories`),
    staleTime: 5 * 60_000,
  });
}
