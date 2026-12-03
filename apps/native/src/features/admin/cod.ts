import type { Tone } from '@/components/ui';
import type { ReconcileResult } from '@/lib/finance-types';

/** Kết quả đối chiếu một dòng của file GHN (giống apps/web/src/pages/admin/cod-reconciliation.tsx) */
export const RECONCILE_RESULT: Record<ReconcileResult, { label: string; tone: Tone }> = {
  MATCHED: { label: 'Khớp', tone: 'success' },
  MISMATCHED: { label: 'Lệch tiền', tone: 'danger' },
  DUPLICATE: { label: 'Trùng (đã đối soát)', tone: 'neutral' },
  NOT_FOUND: { label: 'Không có trên sàn', tone: 'warning' },
  NOT_DELIVERED: { label: 'Chưa giao', tone: 'warning' },
};
