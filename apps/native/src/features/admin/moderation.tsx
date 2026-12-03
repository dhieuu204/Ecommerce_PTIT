/** Nhãn báo cáo vi phạm và ảnh bằng chứng (giống apps/web/src/components/moderation/report-parts.tsx) */
import { View } from 'react-native';
import { Row, T, type Tone } from '@/components/ui';
import { API } from '@/lib/api';
import type { ModerationDecision, ReportStatus, ReportTarget } from '@/lib/moderation-types';
import { PrivateImage } from './parts';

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
  if (d.targetType === 'PRODUCT') return d.action === 'REMOVE' ? 'Gỡ sản phẩm' : 'Khôi phục sản phẩm';
  return d.action === 'SUSPEND' ? 'Đình chỉ shop' : 'Khôi phục shop';
}

/** Ảnh bằng chứng (bucket riêng tư của marketplace, cần đăng nhập) */
export function EvidenceGallery({ keys, empty }: { keys: string[]; empty: string }) {
  if (!keys.length) return <T variant="caption">{empty}</T>;
  return (
    <Row wrap gap={8}>
      {keys.map((k) => (
        <View key={k}>
          <PrivateImage path={`${API.market}/${k}`} size={88} />
        </View>
      ))}
    </Row>
  );
}
