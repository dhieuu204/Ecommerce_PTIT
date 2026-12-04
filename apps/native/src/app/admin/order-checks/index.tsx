import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T, Tabs } from '@/components/ui';
import { CHECK_STATUS, riskLabel, ruleText } from '@/features/admin/order-checks';
import { AdminList } from '@/features/admin/parts';
import { useCountdown } from '@/hooks/use-countdown';
import { API } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { OrderCheck, OrderCheckStatus } from '@/lib/order-types';
import { colors } from '@/theme';

const TABS: Array<{ value: OrderCheckStatus; label: string }> = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'PASSED', label: 'Đã qua' },
  { value: 'REJECTED', label: 'Từ chối' },
  { value: 'TIMEOUT', label: 'Quá hạn' },
  { value: 'CANCELLED', label: 'Đơn đã hủy' },
];

/**
 * Quản trị › Duyệt đơn (RSK-01 đơn lớn, P7 điểm rủi ro; FINANCE). Đơn rủi ro cao lên đầu. Không bao giờ
 * tự duyệt hay tự từ chối: quá hạn thì đơn tự hủy và hoàn tiền.
 */
export default function OrderChecksScreen() {
  const [status, setStatus] = useState<OrderCheckStatus>('PENDING');
  const [highOnly, setHighOnly] = useState(false);
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Duyệt đơn' }} />
      <AdminList<OrderCheck>
        queryKey={['admin', 'order-checks']}
        path={`${API.approval}/admin/order-checks`}
        query={{ status, ...(highOnly ? { highRisk: 'true' } : {}) }}
        keyOf={(c) => c.id}
        emptyIcon="shield-checkmark-outline"
        emptyTitle={status === 'PENDING' ? 'Không có đơn chờ duyệt' : 'Chưa có đơn nào'}
        header={
          <>
            <Tabs value={status} onChange={setStatus} options={TABS} />
            <View
              style={{ backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 6 }}
            >
              <Row between>
                <T>Chỉ đơn rủi ro cao</T>
                <Switch
                  value={highOnly}
                  onValueChange={setHighOnly}
                  trackColor={{ true: colors.primary }}
                />
              </Row>
            </View>
          </>
        }
        renderItem={(c) => <CheckRow c={c} />}
      />
    </RequirePermission>
  );
}

function CheckRow({ c }: { c: OrderCheck }) {
  const left = useCountdown(c.status === 'PENDING' ? c.deadline : null);
  const risk = riskLabel(c);
  return (
    <Card onPress={() => router.push(`/admin/order-checks/${c.id}`)} style={{ gap: 6 }}>
      <Row between>
        <T variant="subtitle">{c.orderCode}</T>
        <Badge label={CHECK_STATUS[c.status].label} tone={CHECK_STATUS[c.status].tone} />
      </Row>
      <T variant="caption" numberOfLines={1}>
        {c.buyer.name} · {c.buyer.email}
      </T>
      <Row between>
        <T bold color={colors.primary}>
          {formatMoney(c.amount)}
        </T>
        <T variant="caption">{c.paymentMethod}</T>
      </Row>
      <Row wrap gap={6}>
        {risk ? <Badge label={risk.label} tone={risk.tone} /> : null}
        {c.rulesHit.map((r, i) => (
          <Badge key={i} label={ruleText(r)} />
        ))}
      </Row>
      <T variant="caption" color={left ? colors.warning : undefined}>
        {left ? `Còn ${left} để quyết` : formatDateTime(c.createdAt)}
      </T>
    </Card>
  );
}
