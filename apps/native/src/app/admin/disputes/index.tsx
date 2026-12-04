import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T, Tabs } from '@/components/ui';
import { DISPUTE_DECISION, DISPUTE_STAGE } from '@/features/admin/disputes';
import { AdminList } from '@/features/admin/parts';
import type { Dispute } from '@/lib/after-sales-types';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';

/** Quản trị › Tranh chấp (DIS-01, SUPPORT): quá hạn phân xử lên đầu */
export default function DisputesScreen() {
  const [status, setStatus] = useState<Dispute['status']>('PENDING');
  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen options={{ title: 'Tranh chấp trả hàng' }} />
      <AdminList<Dispute>
        queryKey={['admin', 'disputes']}
        path={`${API.approval}/admin/disputes`}
        query={{ status }}
        keyOf={(d) => d.id}
        emptyIcon="scale-outline"
        emptyTitle={
          status === 'PENDING' ? 'Không có tranh chấp chờ phân xử' : 'Chưa có tranh chấp nào'
        }
        header={
          <Tabs
            value={status}
            onChange={setStatus}
            options={[
              { value: 'PENDING', label: 'Chờ phân xử' },
              { value: 'RESOLVED', label: 'Đã phân xử' },
            ]}
          />
        }
        renderItem={(d) => (
          <Card onPress={() => router.push(`/admin/disputes/${d.id}`)} style={{ gap: 6 }}>
            <Row between>
              <T bold>{d.returnCode}</T>
              <T bold>{formatMoney(d.maxRefund)}</T>
            </Row>
            <Row wrap gap={6}>
              {d.overdue ? <Badge label="Quá hạn phân xử" tone="danger" /> : null}
              {d.decision ? (
                <Badge
                  label={`${DISPUTE_DECISION[d.decision]}${d.refundAmount ? ` ${formatMoney(d.refundAmount)}` : ''}`}
                  tone="neutral"
                />
              ) : null}
            </Row>
            <T variant="caption">
              {DISPUTE_STAGE[d.stage]} · {d.shop.name} · {d.buyer.name}
            </T>
            <T variant="caption">
              {d.status === 'PENDING'
                ? `Mở ${formatDateTime(d.createdAt)} · hạn ${d.deadline ? formatDateTime(d.deadline) : '—'}`
                : `Quyết bởi ${d.decidedByName} · ${d.decidedAt ? formatDateTime(d.decidedAt) : ''}`}
            </T>
          </Card>
        )}
      />
    </RequirePermission>
  );
}
