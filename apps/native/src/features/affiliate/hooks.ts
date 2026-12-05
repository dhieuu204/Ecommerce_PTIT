/** Hồ sơ cộng tác viên của tôi và ghi lượt bấm khi mở link tiếp thị, như apps/web/src/hooks/use-my-affiliate.ts */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { recordAffiliateClick } from '@/lib/affiliate-link';
import type { MyAffiliate } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';

export const MY_AFFILIATE_KEY = ['affiliate', 'me'] as const;
export const AFFILIATE_WALLET_KEY = ['affiliate', 'wallet'] as const;

/** GET /affiliates/me; chỉ tải khi đã đăng nhập */
export function useMyAffiliate() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...MY_AFFILIATE_KEY, user?.id],
    queryFn: () => api<MyAffiliate>(`${API.market}/affiliates/me`),
    enabled: !!user,
  });
}

/**
 * Trang sản phẩm/shop: có `?aff=` thì ghi lượt bấm rồi bỏ tham số khỏi đường dẫn (quay lại hay tải lại màn không
 * ghi thêm lượt)
 */
export function useAffiliateLanding(
  code: string | undefined,
  target: { productId: string } | { shopId: string } | null,
) {
  const id = target ? ('productId' in target ? target.productId : target.shopId) : null;
  useEffect(() => {
    if (!code || !target) return;
    void recordAffiliateClick(code, target);
    router.setParams({ aff: undefined });
    // chỉ chạy khi mã hoặc trang đổi
  }, [code, id]);
}
