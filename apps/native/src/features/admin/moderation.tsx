/**
 * Nhãn báo cáo vi phạm (giống apps/web/src/components/moderation/report-parts.tsx).
 * Ảnh bằng chứng dùng EvidenceGallery ở components/private-image.tsx.
 */
import type { Tone } from '@/components/ui';
import type { ModerationDecision, ReportStatus, ReportTarget } from '@/lib/moderation-types';

export const REPORT_TARGET_LABEL: Record<ReportTarget, string> = {
  PRODUCT: 'Sản phẩm',
  SHOP: 'Shop',
};

export const REPORT_STATUS: Record<ReportStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Đang chờ xử lý', tone: 'warning' },
  RESOLVED: { label: 'Đã xử lý vi phạm', tone: 'success' },
  DISMISSED: { label: 'Không vi phạm', tone: 'neutral' },
};

/** Tên biện pháp trong lịch sử xử lý */
export function decisionLabel(d: Pick<ModerationDecision, 'targetType' | 'action'>): string {
  if (d.targetType === 'PRODUCT')
    return d.action === 'REMOVE' ? 'Gỡ sản phẩm' : 'Khôi phục sản phẩm';
  return d.action === 'SUSPEND' ? 'Đình chỉ shop' : 'Khôi phục shop';
}
