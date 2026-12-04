import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Button, notify, notifyError, QueryView, Row, Screen, T } from '@/components/ui';
import { ReasonSheet } from '@/components/reason-sheet';
import { ReturnBody } from '@/features/admin/returns';
import type { ReturnRequest } from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';

/** Chi tiết một yêu cầu trả hàng; xác nhận kiện trả thất lạc, xử lý vận đơn trả lỗi quá hạn */
export default function AdminReturnDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ['admin', 'returns', 'detail', id];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<ReturnRequest>(`${API.market}/admin/returns/${id}`),
  });
  const [lost, setLost] = useState(false);
  const [failed, setFailed] = useState<'CANCEL' | 'REFUND' | null>(null);
  const [busy, setBusy] = useState(false);

  async function post(
    path: 'lost' | 'failed-shipment',
    body: object,
    done: (r: ReturnRequest) => string,
  ) {
    setBusy(true);
    try {
      const r = await api<ReturnRequest>(`${API.market}/admin/returns/${id}/${path}`, {
        method: 'POST',
        body,
      });
      qc.setQueryData(key, r);
      void qc.invalidateQueries({ queryKey: ['admin', 'returns'] });
      notify(done(r));
      setLost(false);
      setFailed(null);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen options={{ title: detail.data ? `Yêu cầu ${detail.data.code}` : 'Trả hàng' }} />
      <QueryView query={detail}>
        {(r) => (
          <Screen onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
            <T variant="caption">
              Đơn {r.shopOrderCode} · {r.shop.name} · người mua {r.buyer?.name ?? ''}
            </T>
            <Button
              title="Xem đơn"
              variant="outline"
              small
              onPress={() => router.push(`/admin/orders/${r.orderId}`)}
            />
            {r.actions.canConfirmLost ? (
              <Banner
                tone="danger"
                title="GHN báo kiện trả thất lạc/hư hỏng"
                text="Xác nhận sau khi đã kiểm tra với GHN: người mua được hoàn đủ, shop không bị trừ tiền (sàn chịu, tự khiếu nại GHN)."
              >
                <Button title="Xác nhận thất lạc" small onPress={() => setLost(true)} />
              </Banner>
            ) : null}
            {r.actions.canResolveFailedShipment ? (
              <Banner
                tone="danger"
                title="Vận đơn trả bị GHN từ chối, đã quá hạn giao hàng trả"
                text="Người mua chưa bấm tạo lại vận đơn. Liên hệ người mua rồi chọn: hủy yêu cầu (đơn hoàn tất, shop nhận tiền) hoặc hoàn tiền không cần gửi trả (shop bị trừ như khi tự chọn cách này)."
              >
                <Row wrap>
                  <Button
                    title="Hủy yêu cầu"
                    variant="outline"
                    small
                    onPress={() => setFailed('CANCEL')}
                  />
                  <Button
                    title="Hoàn tiền, không cần gửi trả"
                    small
                    onPress={() => setFailed('REFUND')}
                  />
                </Row>
              </Banner>
            ) : null}
            {r.status === 'DISPUTED' ? (
              <Banner
                tone="warning"
                title="Yêu cầu đang tranh chấp"
                text="Phân xử ở trang Tranh chấp."
              >
                <Button
                  title="Mở Tranh chấp"
                  variant="ghost"
                  small
                  onPress={() => router.push('/admin/disputes')}
                />
              </Banner>
            ) : null}
            <ReturnBody ret={r} />
            <ReasonSheet
              visible={lost}
              title="Xác nhận kiện trả thất lạc?"
              description={`Người mua được hoàn ${formatMoney(r.refundAmount)}; sàn chịu khoản này.`}
              required
              quick={['GHN xác nhận thất lạc', 'GHN xác nhận hư hỏng khi vận chuyển']}
              okText="Xác nhận"
              loading={busy}
              onSubmit={(note) =>
                void post(
                  'lost',
                  { note },
                  () => 'Đã xác nhận thất lạc: người mua được hoàn đủ, sàn chịu.',
                )
              }
              onClose={() => setLost(false)}
            />
            <ReasonSheet
              visible={failed !== null}
              title={failed === 'REFUND' ? 'Hoàn tiền không cần gửi trả?' : 'Hủy yêu cầu trả hàng?'}
              description={
                failed === 'REFUND'
                  ? `Người mua được hoàn ${formatMoney(r.refundAmount)}, giữ lại hàng; shop bị trừ phần tiền hàng tương ứng.`
                  : 'Yêu cầu bị hủy, đơn hoàn tất và tiền về cho shop.'
              }
              required
              quick={['Đã liên hệ người mua nhưng không phản hồi', 'Người mua đồng ý hủy yêu cầu']}
              okText="Xác nhận"
              danger={failed === 'CANCEL'}
              loading={busy}
              onSubmit={(note) =>
                failed &&
                void post('failed-shipment', { result: failed, note }, (x) =>
                  x.status === 'CANCELLED'
                    ? 'Đã hủy yêu cầu: đơn hoàn tất, shop nhận tiền.'
                    : 'Đã chuyển hoàn tiền cho người mua (không cần gửi trả).',
                )
              }
              onClose={() => setFailed(null)}
            />
          </Screen>
        )}
      </QueryView>
    </RequirePermission>
  );
}

function Banner({
  tone,
  title,
  text,
  children,
}: {
  tone: 'danger' | 'warning';
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: tone === 'danger' ? colors.dangerSoft : colors.warningSoft,
        padding: 12,
        borderRadius: radius.card,
        gap: 6,
      }}
    >
      <T bold color={tone === 'danger' ? colors.danger : colors.warning}>
        {title}
      </T>
      <T variant="caption" color={colors.text}>
        {text}
      </T>
      {children}
    </View>
  );
}
