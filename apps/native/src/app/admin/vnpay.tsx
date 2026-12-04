import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
  type Tone,
} from '@/components/ui';
import { REFUND_REASON, REFUND_STATUS } from '@/features/admin/finance';
import { ReasonSheet } from '@/components/reason-sheet';
import { API, api } from '@/lib/api';
import type {
  VnpayExceptionKind,
  VnpayPaymentException,
  VnpayReconciliation,
} from '@/lib/finance-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors } from '@/theme';

const KEY = ['admin', 'vnpay-reconciliation'] as const;

const KIND: Record<VnpayExceptionKind, { label: string; tone: Tone; text: string }> = {
  MISMATCH: {
    label: 'Lệch khi tra cứu lại',
    tone: 'danger',
    text: 'Sàn ghi thành công nhưng VNPay tra cứu lại báo khác (trạng thái hoặc số tiền).',
  },
  UNKNOWN: {
    label: 'Chưa rõ kết quả',
    tone: 'warning',
    text: 'Hệ thống đang tự tra cứu mỗi phút, chưa cần xử lý.',
  },
  LATE_OR_DUPLICATE: {
    label: 'Tiền về muộn / trả trùng',
    tone: 'warning',
    text: 'Tiền về sau khi đơn hết hạn hoặc đã được trả; hệ thống đã tạo khoản hoàn.',
  },
};

/**
 * Quản trị › Đối soát VNPay (PAY-05, FINANCE): job mỗi đêm tra cứu lại giao dịch thành công gần đây;
 * màn hình gom các khoản cần xem để admin ghi chú xử lý. Có nút chạy ngay.
 */
export default function VnpayReconciliationScreen() {
  const qc = useQueryClient();
  const view = useQuery({
    queryKey: KEY,
    queryFn: () => api<VnpayReconciliation>(`${API.payment}/admin/vnpay-reconciliation`),
  });
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState<VnpayPaymentException | null>(null);
  const [saving, setSaving] = useState(false);

  async function run() {
    setRunning(true);
    try {
      const r = await api<VnpayReconciliation & { checked: number; mismatched: number }>(
        `${API.payment}/admin/vnpay-reconciliation/run`,
        { method: 'POST' },
      );
      qc.setQueryData(KEY, r);
      notify(`Đã tra cứu lại ${r.checked} giao dịch, ${r.mismatched} khoản lệch.`);
    } catch (e) {
      notifyError(e);
    } finally {
      setRunning(false);
    }
  }

  async function saveNote(text: string) {
    if (!target) return;
    setSaving(true);
    try {
      await api<VnpayPaymentException>(
        `${API.payment}/admin/vnpay-reconciliation/payments/${target.paymentId}/note`,
        {
          method: 'POST',
          body: { note: text },
        },
      );
      void qc.invalidateQueries({ queryKey: KEY });
      notify('Đã ghi chú, khoản này đánh dấu đã xử lý.');
      setTarget(null);
    } catch (e) {
      notifyError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Đối soát VNPay' }} />
      <QueryView query={view}>
        {(d) => {
          const simulated = d.payments.concat(d.resolved).some((p) => p.gateway === 'MOCK');
          return (
            <Screen onRefresh={() => void view.refetch()} refreshing={view.isRefetching}>
              <T variant="caption">
                Mỗi đêm lúc 2 giờ, hệ thống tra cứu lại các giao dịch thành công 2 ngày gần nhất.
                Khoản lệch, chưa rõ hoặc tiền về muộn hiện ở đây.
              </T>
              {simulated ? <Badge label="Có giao dịch MÔ PHỎNG" tone="info" /> : null}
              <Card style={{ gap: 8 }}>
                <T>
                  Lần đối soát gần nhất:{' '}
                  <T bold>{d.lastRunAt ? formatDateTime(d.lastRunAt) : 'chưa chạy lần nào'}</T>
                </T>
                <Button
                  title="Chạy đối soát ngay"
                  icon="refresh"
                  loading={running}
                  onPress={() => void run()}
                />
              </Card>

              <Section title={`Giao dịch cần xem (${d.payments.length})`}>
                {d.payments.length === 0 ? (
                  <EmptyState
                    icon="checkmark-circle-outline"
                    title="Không có khoản lệch"
                    description="Mọi giao dịch đã tra cứu đều khớp với VNPay."
                  />
                ) : (
                  d.payments.map((p) => (
                    <PaymentRow
                      key={p.paymentId}
                      p={p}
                      onNote={p.kind === 'UNKNOWN' ? undefined : () => setTarget(p)}
                    />
                  ))
                )}
              </Section>

              <Section
                title={`Khoản hoàn chưa rõ / chờ hoàn tay (${d.refunds.length})`}
                right={
                  <Button
                    title="Mở Hoàn tiền"
                    variant="ghost"
                    small
                    onPress={() => router.push('/admin/refunds')}
                  />
                }
              >
                {d.refunds.length === 0 ? (
                  <T muted>Không có khoản hoàn cần xem.</T>
                ) : (
                  d.refunds.map((r) => (
                    <View key={r.refundId} style={{ gap: 2, paddingVertical: 4 }}>
                      <Row between>
                        <T bold>{r.orderCode ?? '—'}</T>
                        <T bold>{formatMoney(r.amount)}</T>
                      </Row>
                      <T variant="caption">
                        {REFUND_REASON[r.reason]} · {formatDateTime(r.createdAt)}
                      </T>
                      {r.lastError ? (
                        <T variant="caption" color={colors.danger}>
                          {r.lastError}
                        </T>
                      ) : null}
                      <Badge
                        label={REFUND_STATUS[r.status].label}
                        tone={REFUND_STATUS[r.status].tone}
                      />
                    </View>
                  ))
                )}
              </Section>

              {d.resolved.length > 0 ? (
                <Section title="Đã xử lý gần đây">
                  {d.resolved.map((p) => (
                    <PaymentRow key={p.paymentId} p={p} />
                  ))}
                </Section>
              ) : null}

              <ReasonSheet
                visible={!!target}
                title={`Ghi chú xử lý ${target?.ref ?? ''}`}
                description="Ghi rõ đã kiểm tra gì (sao kê, trang merchant VNPay...) và kết quả. Thao tác được ghi nhật ký."
                label="Ghi chú"
                required
                quick={[
                  'Đã đối chiếu sao kê, tiền đã về đúng',
                  'VNPay xác nhận giao dịch thành công',
                  'Đã hoàn tiền cho người mua',
                ]}
                okText="Lưu ghi chú"
                loading={saving}
                onSubmit={(t) => void saveNote(t)}
                onClose={() => setTarget(null)}
              />
            </Screen>
          );
        }}
      </QueryView>
    </RequirePermission>
  );
}

function PaymentRow({ p, onNote }: { p: VnpayPaymentException; onNote?: () => void }) {
  const k = KIND[p.kind];
  const resolved = p.reconcileStatus === 'RESOLVED';
  return (
    <View style={{ gap: 3, paddingVertical: 6 }}>
      <Row between>
        <Pressable onPress={() => router.push(`/admin/orders/${p.orderId}`)}>
          <T bold color={colors.info}>
            {p.orderCode ?? p.orderId}
          </T>
        </Pressable>
        <T bold>{formatMoney(p.amount)}</T>
      </Row>
      <T variant="caption">
        {p.gateway === 'MOCK' ? 'MÔ PHỎNG' : 'VNPay'} · {p.ref}
      </T>
      {resolved ? (
        <Badge label="Đã xử lý" tone="success" />
      ) : (
        <Badge label={k.label} tone={k.tone} />
      )}
      <T variant="caption">
        {resolved ? p.reconcileNote : k.text}
        {p.paidAt ? ` · trả lúc ${formatDateTime(p.paidAt)}` : ''}
        {p.transactionNo ? ` · GD ${p.transactionNo}` : ''}
      </T>
      {onNote && !resolved ? (
        <Button title="Ghi chú xử lý" variant="outline" small onPress={onNote} />
      ) : null}
    </View>
  );
}
