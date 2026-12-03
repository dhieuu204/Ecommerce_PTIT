import { IconRefresh } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { CART_KEY } from '@/hooks/use-cart';
import { API, api } from '@/lib/api';
import type { ShopOrderStatus } from '@/lib/order-types';
import { cn } from '@/lib/utils';

/** Đơn con đã xong việc (hoàn tất, đã hủy, đã hoàn hàng, giao thất bại) thì cho mua lại (ORD-06) */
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

/**
 * "Mua lại": thêm các món của đơn con vào giỏ (giá hiện tại, không quá số còn bán được), giỏ chỉ chọn sẵn các
 * món này rồi mở trang giỏ. Món không thêm được thì báo kèm lý do.
 */
export function ReorderButton({
  shopOrderId,
  className,
}: {
  shopOrderId: string;
  className?: string;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const reorder = useMutation({
    mutationFn: () =>
      api<ReorderResult>(`${API.market}/cart/reorder`, {
        method: 'POST',
        body: { shopOrderId },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: CART_KEY });
      const lines = r.notices
        .map((n) => `${n.productName}${n.variantName ? ` (${n.variantName})` : ''}: ${n.message}`)
        .join('\n');
      if (r.itemIds.length === 0) {
        toast.error('Các sản phẩm của đơn này hiện chưa mua lại được.', {
          description: lines,
          duration: 6000,
        });
        return;
      }
      if (lines) {
        toast.warning('Có sản phẩm chưa thêm đủ vào giỏ', { description: lines, duration: 6000 });
      }
      navigate('/gio-hang');
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <button
      type="button"
      onClick={() => reorder.mutate()}
      disabled={reorder.isPending}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy/40 px-4 text-sm font-medium text-navy transition hover:bg-champagne-50 disabled:opacity-60',
        className,
      )}
    >
      <IconRefresh className={cn('size-4', reorder.isPending && 'animate-spin')} />
      Mua lại
    </button>
  );
}
