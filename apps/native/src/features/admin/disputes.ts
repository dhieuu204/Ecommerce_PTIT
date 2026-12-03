import type { Dispute } from '@/lib/after-sales-types';

/** Giai đoạn và kết quả tranh chấp (giống apps/web/src/pages/admin/disputes.tsx) */
export const DISPUTE_STAGE: Record<Dispute['stage'], string> = {
  REQUEST_REJECTED: 'Shop từ chối, người mua khiếu nại',
  GOODS_PROBLEM: 'Shop báo hàng trả về không đúng',
};

export const DISPUTE_DECISION: Record<NonNullable<Dispute['decision']>, string> = {
  ACCEPT_RETURN: 'Chấp nhận trả hàng',
  REFUND: 'Hoàn tiền',
  REJECT: 'Không hoàn',
};
