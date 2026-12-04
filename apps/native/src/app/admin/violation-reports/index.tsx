import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Img, Row, T, Tabs } from '@/components/ui';
import { REPORT_STATUS, REPORT_TARGET_LABEL } from '@/features/admin/moderation';
import { AdminList, FilterChips } from '@/features/admin/parts';
import { API } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { AdminReport, ReportStatus, ReportTarget } from '@/lib/moderation-types';
import { radius } from '@/theme';

const TABS: Array<{ value: ReportStatus; label: string }> = [
  { value: 'PENDING', label: 'Chờ xử lý' },
  { value: 'RESOLVED', label: 'Đã xử lý' },
  { value: 'DISMISSED', label: 'Đã bác' },
];

/**
 * Quản trị › Báo cáo vi phạm (MOD-01, MODERATION): chờ lâu nhất lên đầu. Xử lý một báo cáo thì mọi
 * báo cáo đang chờ của cùng đối tượng được xử lý theo.
 */
export default function ViolationReportsScreen() {
  const [status, setStatus] = useState<ReportStatus>('PENDING');
  const [target, setTarget] = useState<ReportTarget | 'ALL'>('ALL');
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen options={{ title: 'Báo cáo vi phạm' }} />
      <AdminList<AdminReport>
        queryKey={['admin', 'violation-reports']}
        path={`${API.approval}/admin/reports`}
        query={{ status, targetType: target === 'ALL' ? undefined : target }}
        keyOf={(r) => r.id}
        emptyIcon="flag-outline"
        emptyTitle={status === 'PENDING' ? 'Không có báo cáo chờ xử lý' : 'Chưa có báo cáo nào'}
        emptyText={status === 'PENDING' ? 'Báo cáo mới của người mua sẽ hiện ở đây.' : undefined}
        header={
          <>
            <Tabs value={status} onChange={setStatus} options={TABS} />
            <FilterChips
              value={target}
              onChange={setTarget}
              options={[
                { value: 'ALL', label: 'Tất cả' },
                { value: 'PRODUCT', label: 'Sản phẩm' },
                { value: 'SHOP', label: 'Shop' },
              ]}
            />
          </>
        }
        renderItem={(r) => (
          <Card onPress={() => router.push(`/admin/violation-reports/${r.id}`)}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Img uri={r.targetImage} size={52} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1, gap: 4 }}>
                <T bold numberOfLines={2}>
                  {r.targetName}
                </T>
                <Row wrap gap={6}>
                  <Badge label={REPORT_TARGET_LABEL[r.targetType]} tone="info" />
                  {r.status === 'PENDING' && r.pendingCount > 1 ? (
                    <Badge label={`${r.pendingCount} báo cáo đang chờ`} tone="danger" />
                  ) : null}
                  {r.status !== 'PENDING' ? (
                    <Badge
                      label={REPORT_STATUS[r.status].label}
                      tone={REPORT_STATUS[r.status].tone}
                    />
                  ) : null}
                </Row>
                <T variant="caption">
                  {r.reasonLabel || r.reason} · {r.reporter.name}
                </T>
                <T variant="caption">
                  {r.status === 'PENDING'
                    ? `Gửi ${formatDateTime(r.createdAt)}`
                    : `Xử lý bởi ${r.handledByName ?? ''} · ${formatDateTime(r.handledAt)}`}
                </T>
              </View>
            </Row>
          </Card>
        )}
      />
    </RequirePermission>
  );
}
