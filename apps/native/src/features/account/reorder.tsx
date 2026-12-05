/**
 * "Mua lại" (ORD-06), như ReorderButton của web: thêm các món của đơn con vào giỏ (giá hiện tại, không quá số còn
 * bán được; máy chủ chỉ chọn sẵn các món này) rồi mở giỏ. Món không thêm được thì báo kèm lý do.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Button, notify, notifyError } from '@/components/ui';
import { CART_KEY } from '@/features/shopping/cart';
import { API, api } from '@/lib/api';
import type { ShopOrderStatus } from '@/lib/order-types';

/** Đơn con đã xong việc (hoàn tất, đã hủy, đã hoàn hàng, giao thất bại) thì cho mua lại */
export const REORDERABLE: ShopOrderStatus[] = [
  'COMPLETED',
  'CANCELLED',
  'RETURNED',
  'FAILED',
  'INCIDENT_RESOLVED',
];

interface ReorderResult {
  itemIds: string[];
  notices: Array<{ productName: string; variantName: string; message: string }>;
  count: number;
}

export function ReorderButton({ shopOrderId }: { shopOrderId: string }) {
  const qc = useQueryClient();
  const reorder = useMutation({
    mutationFn: () =>
      api<ReorderResult>(`${API.market}/cart/reorder`, { method: 'POST', body: { shopOrderId } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: CART_KEY });
      const lines = r.notices
        .map((n) => `${n.productName}${n.variantName ? ` (${n.variantName})` : ''}: ${n.message}`)
        .join('\n');
      if (r.itemIds.length === 0) {
        notify(`Các sản phẩm của đơn này hiện chưa mua lại được.${lines ? `\n${lines}` : ''}`);
        return;
      }
      if (lines) notify(`Có sản phẩm chưa thêm đủ vào giỏ:\n${lines}`);
      router.navigate('/cart');
    },
    onError: notifyError,
  });
  return (
    <Button
      title="Mua lại"
      variant="outline"
      small
      icon="refresh"
      loading={reorder.isPending}
      // Bấm liền tay không gửi hai lần
      onPress={() => !reorder.isPending && reorder.mutate()}
    />
  );
}
