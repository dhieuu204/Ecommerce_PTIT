/**
 * Giỏ hàng: tải giỏ, thêm vào giỏ, mua ngay, sửa dòng (số lượng, phân loại, xóa), chọn nhiều.
 * Giống apps/web/src/hooks/use-cart.ts và pages/cart/cart-actions.ts. API trả cả giỏ mới nên ghi thẳng vào
 * bộ nhớ đệm; sửa tạm trên máy trước để giao diện phản hồi ngay.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { notify } from '@/components/ui';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { Cart, CartItem } from '@/lib/catalog-types';

export const CART_KEY = ['cart'] as const;
const WRITE_KEY = ['cart-write'] as const;
const url = `${API.market}/cart`;

/** Câu báo lỗi giỏ hàng theo mã lỗi (POST /cart/items, PATCH /cart/items/{id}) */
export function cartErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Có lỗi xảy ra, bạn thử lại.';
  switch (error.code) {
    case 'NOT_ENOUGH_STOCK': {
      const available = Number(error.details.available ?? 0);
      if (available <= 0) return 'Sản phẩm này đã hết hàng.';
      return error.message || `Chỉ còn ${available} sản phẩm.`;
    }
    case 'OWN_PRODUCT':
      return 'Đây là sản phẩm của shop bạn. Bạn không thể tự mua hàng của shop mình.';
    case 'PRODUCT_UNAVAILABLE':
      return 'Sản phẩm này hiện không còn bán.';
    case 'CART_FULL':
      return `Giỏ hàng đã đầy. ${error.message}`;
    case 'INVALID_VARIANT':
      return 'Phân loại này không thuộc sản phẩm trong giỏ.';
    case 'NOT_FOUND':
      return error.message || 'Không tìm thấy sản phẩm này.';
    default:
      return error.message;
  }
}

export const notifyCartError = (e: unknown) => notify(cartErrorText(e));

/** Số dòng trong giỏ (GET /cart/count); chỉ khi đã đăng nhập */
export function useCartCount() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...CART_KEY, 'count', user?.id],
    queryFn: () => api<{ count: number }>(`${url}/count`),
    enabled: !!user,
    select: (d) => d.count,
  });
}

/** Giỏ hàng đầy đủ (GET /cart) */
export function useCart() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...CART_KEY, 'full', user?.id],
    queryFn: () => api<Cart>(url),
    enabled: !!user,
  });
}

/** Thêm vào giỏ (POST /cart/items) */
export function useAddToCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { variantId: string; quantity: number }) =>
      api<{ itemId: string; quantity: number; count: number }>(`${url}/items`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CART_KEY }),
  });
}

/**
 * Mua ngay: đưa sản phẩm vào giỏ rồi sang thẳng trang đặt hàng với đúng sản phẩm này. Dòng đã có sẵn thì API
 * cộng dồn số lượng, nên đặt lại đúng số khách vừa chọn.
 */
export function useBuyNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { variantId: string; quantity: number }) => {
      const added = await api<{ itemId: string; quantity: number }>(`${url}/items`, {
        method: 'POST',
        body,
      });
      if (added.quantity !== body.quantity) {
        await api(`${url}/items/${added.itemId}`, {
          method: 'PATCH',
          body: { quantity: body.quantity },
        });
      }
      return added.itemId;
    },
    onSuccess: (itemId) => {
      void qc.invalidateQueries({ queryKey: CART_KEY });
      router.push({ pathname: '/checkout', params: { items: itemId } });
    },
    onError: notifyCartError,
  });
}

/** Tính lại tình trạng số lượng và tổng tiền sau khi sửa tạm trên máy */
function recompute(cart: Cart): Cart {
  let selectedCount = 0;
  let selectedTotal = 0;
  const shops = cart.shops.map((g) => ({
    ...g,
    items: g.items.map((it) => {
      let state = it.state;
      if (state === 'OK' || state === 'NOT_ENOUGH_STOCK')
        state = it.quantity > it.available ? 'NOT_ENOUGH_STOCK' : 'OK';
      if (it.selected && state === 'OK') {
        selectedCount += 1;
        selectedTotal += it.price * it.quantity;
      }
      return state === it.state ? it : { ...it, state };
    }),
  }));
  return { shops, selectedCount, selectedTotal };
}

function mapItems(cart: Cart, ids: string[], patch: (it: CartItem) => CartItem): Cart {
  const set = new Set(ids);
  return recompute({
    ...cart,
    shops: cart.shops.map((g) => ({
      ...g,
      items: g.items.map((it) => (set.has(it.id) ? patch(it) : it)),
    })),
  });
}

function dropItems(cart: Cart, ids: string[]): Cart {
  const set = new Set(ids);
  return recompute({
    ...cart,
    shops: cart.shops
      .map((g) => ({ ...g, items: g.items.filter((it) => !set.has(it.id)) }))
      .filter((g) => g.items.length > 0),
  });
}

function useCartWrite<V>(
  request: (v: V) => Promise<Cart>,
  optimistic?: (cart: Cart, v: V) => Cart,
) {
  const qc = useQueryClient();
  const user = useCurrentUser();
  const fullKey = [...CART_KEY, 'full', user?.id];
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: request,
    onMutate: async (v: V) => {
      if (!optimistic) return;
      await qc.cancelQueries({ queryKey: fullKey });
      const prev = qc.getQueryData<Cart>(fullKey);
      if (prev) qc.setQueryData(fullKey, optimistic(prev, v));
    },
    onSuccess: (cart) => {
      // Chỉ lấy kết quả của thao tác cuối, tránh giỏ nhảy qua lại
      if (qc.isMutating({ mutationKey: WRITE_KEY }) <= 1) qc.setQueryData(fullKey, cart);
      void qc.invalidateQueries({ queryKey: [...CART_KEY, 'count'] });
    },
    onError: (error) => {
      notifyCartError(error);
      void qc.invalidateQueries({ queryKey: CART_KEY });
    },
  });
}

/** Một dòng giỏ: đổi số lượng, đổi phân loại, xóa */
export function useCartItemActions(itemId: string) {
  const setQuantity = useCartWrite(
    (quantity: number) =>
      api<Cart>(`${url}/items/${itemId}`, { method: 'PATCH', body: { quantity } }),
    (cart, quantity) => mapItems(cart, [itemId], (it) => ({ ...it, quantity })),
  );
  const setVariant = useCartWrite((variantId: string) =>
    api<Cart>(`${url}/items/${itemId}`, { method: 'PATCH', body: { variantId } }),
  );
  const remove = useCartWrite(
    () => api<Cart>(`${url}/items/${itemId}`, { method: 'DELETE' }),
    (cart) => dropItems(cart, [itemId]),
  );
  return { setQuantity, setVariant, remove };
}

/** Nhiều dòng: chọn/bỏ chọn, xóa nhiều */
export function useCartBulkActions() {
  const select = useCartWrite(
    (v: { itemIds: string[]; selected: boolean }) =>
      api<Cart>(`${url}/selection`, { method: 'POST', body: v }),
    (cart, v) => mapItems(cart, v.itemIds, (it) => ({ ...it, selected: v.selected })),
  );
  const removeMany = useCartWrite(
    (itemIds: string[]) => api<Cart>(`${url}/items/remove`, { method: 'POST', body: { itemIds } }),
    (cart, itemIds) => dropItems(cart, itemIds),
  );
  return { select, removeMany };
}
