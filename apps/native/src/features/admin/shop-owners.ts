import { useQuery } from '@tanstack/react-query';
import type { Page } from '@san/shared';
import type { ShopApprovalRow } from '@/lib/admin-types';
import { API, api } from '@/lib/api';

export interface ShopOwner {
  ownerName: string;
  ownerEmail: string;
  /** Hồ sơ mở shop đã duyệt (để mở Duyệt shop › chi tiết) */
  approvalId: string;
}

/**
 * Tên và email chủ shop. marketplace-service chỉ lưu ownerId, nên lấy từ hồ sơ mở shop đã duyệt của
 * approval-service (cùng bộ quyền MODERATION): một lần tải tối đa 100 hồ sơ, giữ 5 phút.
 */
export function useShopOwners() {
  return useQuery({
    queryKey: ['admin', 'shop-owners'],
    queryFn: async () => {
      const page = await api<Page<ShopApprovalRow>>(`${API.approval}/admin/shop-approvals`, {
        query: { status: 'APPROVED', type: 'REGISTER', page: 1, pageSize: 100 },
      });
      return new Map<string, ShopOwner>(
        page.items.map((r) => [
          r.shopId,
          { ownerName: r.ownerName, ownerEmail: r.ownerEmail, approvalId: r.id },
        ]),
      );
    },
    staleTime: 5 * 60_000,
  });
}
