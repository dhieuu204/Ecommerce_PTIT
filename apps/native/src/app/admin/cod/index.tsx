import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T } from '@/components/ui';
import { RECONCILE_RESULT } from '@/features/admin/cod';
import { AdminList } from '@/features/admin/parts';
import { API } from '@/lib/api';
import type { CodReconciliation, ReconcileResult } from '@/lib/finance-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors } from '@/theme';

/**
 * Quản trị › Đối soát COD (COD-02, SHIP-05, FINANCE): các lần nhập file GHN chuyển tiền COD và kết quả.
 * Nhập file .xlsx/.csv làm trên bản web (app chưa chọn được file tài liệu); xem và xử lý dòng lệch làm ở đây.
 */
export default function CodReconciliationsScreen() {
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Đối soát COD' }} />
      <AdminList<CodReconciliation>
        queryKey={['admin', 'cod-reconciliations']}
        path={`${API.payment}/admin/cod-reconciliations`}
        query={{}}
        keyOf={(r) => r.id}
        emptyIcon="document-text-outline"
        emptyTitle="Chưa nhập file đối soát nào"
        header={
          <View style={{ backgroundColor: colors.card, padding: 12, gap: 4 }}>
            <T variant="caption">
              Đối chiếu file GHN chuyển tiền thu hộ với đơn trên sàn. Dòng khớp: tiền COD coi là đã
              về, tiền seller được xét chuyển khả dụng.
            </T>
            <T variant="caption" color={colors.info}>
              Nhập file đối soát (.xlsx/.csv) hoặc tải file mẫu, file MÔ PHỎNG trên bản web: Quản
              trị › Đối soát COD.
            </T>
          </View>
        }
        renderItem={(r) => (
          <Card onPress={() => router.push(`/admin/cod/${r.id}`)} style={{ gap: 6 }}>
            <Row between>
              <T bold numberOfLines={1} style={{ flex: 1 }}>
                {r.fileName}
              </T>
              <T bold>{formatMoney(r.totalCod)}</T>
            </Row>
            <T variant="caption">
              {r.uploadedByName} · {formatDateTime(r.createdAt)} · {r.totalRows} dòng
            </T>
            <Counts r={r} />
          </Card>
        )}
      />
    </RequirePermission>
  );
}

function Counts({ r }: { r: CodReconciliation }) {
  const parts: Array<[ReconcileResult, number]> = [
    ['MATCHED', r.matched],
    ['MISMATCHED', r.mismatched],
    ['DUPLICATE', r.duplicated],
    ['NOT_FOUND', r.notFound],
    ['NOT_DELIVERED', r.notDelivered],
  ];
  return (
    <Row wrap gap={6}>
      {parts
        .filter(([, n]) => n > 0)
        .map(([k, n]) => (
          <Badge
            key={k}
            label={`${RECONCILE_RESULT[k].label}: ${n}`}
            tone={RECONCILE_RESULT[k].tone}
          />
        ))}
    </Row>
  );
}
