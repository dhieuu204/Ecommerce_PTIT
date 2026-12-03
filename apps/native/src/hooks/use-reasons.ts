import { useQuery } from '@tanstack/react-query';
import { API, api } from '@/lib/api';
import type { ReasonGroup, ReasonItem, ReasonLists } from '@/lib/reason-types';

/** Danh sách lý do của người mua, người bán (GET /reasons) */
export const reasonsKey = ['reasons'] as const;
/** Danh sách lý do của mọi nhóm (GET /admin/reasons) */
export const adminReasonsKey = ['admin', 'reasons'] as const;

const ADMIN_GROUPS: ReasonGroup[] = [
  'ADMIN_CANCEL',
  'SHOP_REJECT',
  'SHOP_SUSPEND',
  'PRODUCT_REMOVE',
  'REVIEW_REMOVE',
  'FLASH_REMOVE',
  'ORDER_REJECT',
  'AFFILIATE_REJECT',
  'AFFILIATE_SUSPEND',
  'WITHDRAWAL_REJECT',
  'ADJUSTMENT_REJECT',
];

/** Lý do của một nhóm do admin đặt (ADM-07). Đang tải hoặc tải lỗi thì rỗng (vẫn tự ghi lý do được) */
export function useReasons(group: ReasonGroup) {
  const admin = ADMIN_GROUPS.includes(group);
  const q = useQuery({
    queryKey: admin ? adminReasonsKey : reasonsKey,
    queryFn: async (): Promise<Partial<ReasonLists>> =>
      admin
        ? (await api<{ lists: ReasonLists }>(`${API.market}/admin/reasons`)).lists
        : api<Partial<ReasonLists>>(`${API.market}/reasons`),
    staleTime: 60_000,
  });
  const items: ReasonItem[] = q.data?.[group] ?? [];
  return { items, isPending: q.isPending, isError: q.isError, refetch: q.refetch };
}

/** Chữ của các lý do, dùng cho hộp chọn lý do */
export const useReasonLabels = (group: ReasonGroup): string[] =>
  useReasons(group).items.map((r) => r.label);
