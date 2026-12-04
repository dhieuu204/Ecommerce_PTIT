import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Divider,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  StatTile,
  T,
  MoneyRow,
} from '@/components/ui';
import {
  CHECK_STATUS,
  isScored,
  riskLabel,
  ruleText,
  SCORED_LABEL,
  VIA_LABEL,
} from '@/features/admin/order-checks';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { useCountdown } from '@/hooks/use-countdown';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { OrderCheck } from '@/lib/order-types';
import { colors } from '@/theme';

/**
 * Chi tiết một đơn cần duyệt: đơn, luật đã chạm kèm điểm và lý do (P7), lịch sử mua của buyer,
 * tài khoản liên kết, nút duyệt/từ chối
 */
export default function OrderCheckDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuery({
    queryKey: ['admin', 'order-checks', 'detail', id],
    queryFn: () => api<OrderCheck>(`${API.approval}/admin/order-checks/${id}`),
  });
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen
        options={{ title: detail.data ? `Đơn ${detail.data.orderCode}` : 'Duyệt đơn' }}
      />
      <QueryView query={detail}>
        {(c) => (
          <Detail c={c} refetch={() => void detail.refetch()} refreshing={detail.isRefetching} />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function Detail({
  c,
  refetch,
  refreshing,
}: {
  c: OrderCheck;
  refetch: () => void;
  refreshing: boolean;
}) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const rejectReasons = useReasonLabels('ORDER_REJECT');
  const [busy, setBusy] = useState(false);
  const left = useCountdown(c.status === 'PENDING' ? c.deadline : null);
  const risk = riskLabel(c);

  async function decide(body: { decision: 'APPROVE' | 'REJECT'; reason?: string }) {
    setBusy(true);
    try {
      const r = await api<OrderCheck>(`${API.approval}/admin/order-checks/${c.id}/decision`, {
        method: 'POST',
        body,
      });
      qc.setQueryData(['admin', 'order-checks', 'detail', c.id], r);
      void qc.invalidateQueries({ queryKey: ['admin', 'order-checks'] });
      notify(r.status === 'PASSED' ? 'Đã duyệt đơn.' : 'Đã từ chối đơn.');
      setRejecting(false);
    } catch (e) {
      notifyError(e);
      refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      onRefresh={refetch}
      refreshing={refreshing}
      footer={
        c.status === 'PENDING' ? (
          <Row>
            <Button
              title="Từ chối"
              variant="outline"
              flex
              disabled={busy}
              onPress={() => setRejecting(true)}
            />
            <Button
              title="Duyệt đơn"
              flex
              loading={busy}
              onPress={() => void decide({ decision: 'APPROVE' })}
            />
          </Row>
        ) : undefined
      }
    >
      <Card style={{ gap: 6 }}>
        <T variant="caption">Nhận lúc {formatDateTime(c.createdAt)}</T>
        <Row wrap gap={6}>
          {risk ? <Badge label={risk.label} tone={risk.tone} /> : null}
          <Badge label={CHECK_STATUS[c.status].label} tone={CHECK_STATUS[c.status].tone} />
        </Row>
        {c.status === 'PENDING' ? (
          <>
            <T>Đơn chạm luật: {c.rulesHit.map(ruleText).join(', ')}</T>
            <T variant="caption" color={colors.warning}>
              {left ? `Còn ${left} để quyết; quá hạn đơn tự hủy.` : 'Đã tới hạn; đơn sẽ tự hủy.'}
            </T>
          </>
        ) : (
          <T variant="caption">
            {c.decidedByName ? `${c.decidedByName} · ` : ''}
            {formatDateTime(c.decidedAt)}
            {c.reason ? ` · Lý do: ${c.reason}` : ''}
          </T>
        )}
      </Card>

      {c.rulesHit.length > 0 ? (
        <Section title="Luật đã chạm">
          {c.rulesHit.map((r, i) => (
            <View key={i} style={{ gap: 2 }}>
              <Row between>
                <T bold style={{ flex: 1 }}>
                  {isScored(r)
                    ? SCORED_LABEL[r.rule]
                    : r.rule === 'TOTAL'
                      ? 'Đơn giá trị lớn'
                      : 'Đơn COD giá trị lớn'}
                </T>
                <Badge
                  label={isScored(r) ? `+${r.points} điểm` : 'Luật cứng'}
                  tone={isScored(r) ? 'warning' : 'danger'}
                />
              </Row>
              <T variant="caption">
                {isScored(r) ? r.detail : `Từ ${formatMoney(r.threshold)} luôn cần duyệt`}
              </T>
            </View>
          ))}
          {c.riskScore > 0 ? (
            <Row between>
              <T bold>Tổng điểm rủi ro</T>
              <T bold color={c.riskLevel === 'HIGH' ? colors.danger : colors.warning}>
                {c.riskScore}
              </T>
            </Row>
          ) : null}
        </Section>
      ) : null}

      {c.order?.shopOrders.map((so) => (
        <Section key={so.shopOrderId} title={`${so.shopName} · ${so.code}`}>
          {so.items.map((it, i) => (
            <Row key={i} between style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T>{it.name}</T>
                <T variant="caption">
                  {it.variant ? `${it.variant} · ` : ''}x{it.quantity}
                </T>
              </View>
              <T>{formatMoney(it.price * it.quantity)}</T>
            </Row>
          ))}
          <Divider />
          <MoneyRow label="Tiền hàng" value={so.subtotal} />
          {so.shopDiscount ? <MoneyRow label="Voucher shop" value={-so.shopDiscount} /> : null}
          {so.platformDiscount ? (
            <MoneyRow label="Voucher sàn" value={-so.platformDiscount} />
          ) : null}
          <MoneyRow label="Phí vận chuyển" value={so.shippingFee} />
          <MoneyRow label="Buyer trả cho shop này" value={so.total} strong />
        </Section>
      ))}

      <Section title={`Người mua: ${c.buyer.name}`}>
        <T muted>{c.buyer.email}</T>
        {c.order ? <T variant="caption">Nhận hàng tại: {c.order.shippingProvince}</T> : null}
        {c.buyerStats ? (
          <Row wrap>
            <StatTile label="Đơn trước" value={String(c.buyerStats.orders)} />
            <StatTile label="Tổng tiền" value={formatMoney(c.buyerStats.total)} />
            <StatTile
              label="Bị từ chối"
              value={String(c.buyerStats.rejected)}
              tone={c.buyerStats.rejected > 0 ? 'danger' : undefined}
            />
            <StatTile label="Đã hoàn tất" value={String(c.buyerStats.completed)} />
            <StatTile
              label="Giao thất bại"
              value={String(c.buyerStats.deliveryFailed)}
              tone={c.buyerStats.deliveryFailed > 0 ? 'danger' : undefined}
            />
            <StatTile
              label="Trả hàng"
              value={String(c.buyerStats.returned)}
              tone={c.buyerStats.returned > 0 ? 'danger' : undefined}
            />
          </Row>
        ) : null}
      </Section>

      {c.linkedAccounts && c.linkedAccounts.length > 0 ? (
        <Section title="Tài khoản liên kết">
          <T variant="caption">
            Dùng chung số điện thoại nhận, địa chỉ hoặc thiết bị với đơn này. Gia đình, công ty cũng
            có thể dùng chung: hãy xem cả lịch sử trước khi quyết.
          </T>
          {c.linkedAccounts.map((a) => (
            <View key={a.buyerId} style={{ gap: 2 }}>
              <T bold>{a.name}</T>
              <T variant="caption">
                {a.email} · {a.orders} đơn
              </T>
              <T variant="caption" color={colors.warning}>
                Trùng {a.via.map((v) => VIA_LABEL[v]).join(', ')}
              </T>
            </View>
          ))}
        </Section>
      ) : null}

      <Section>
        <T variant="caption">Thanh toán: {c.paymentMethod}</T>
        <MoneyRow label="Tổng đơn" value={c.amount} strong />
      </Section>

      <ReasonSheet
        visible={rejecting}
        title="Từ chối đơn này?"
        description="Mọi đơn con bị hủy; nếu người mua đã trả, sàn hoàn đủ tiền."
        reasons={rejectReasons}
        okText="Từ chối đơn"
        danger
        loading={busy}
        onSubmit={(reason) => void decide({ decision: 'REJECT', reason })}
        onClose={() => setRejecting(false)}
      />
    </Screen>
  );
}
