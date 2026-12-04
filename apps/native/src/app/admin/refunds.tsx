import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Field,
  notify,
  notifyError,
  Row,
  Sheet,
  T,
  Tabs,
} from '@/components/ui';
import { REFUND_REASON, REFUND_STATUS } from '@/features/admin/finance';
import { PrivateImage } from '@/components/private-image';
import { AdminList, ReceiptPicker } from '@/features/admin/parts';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { AdminRefund, AdminRefundStatus } from '@/lib/order-types';
import { colors } from '@/theme';

const TABS: Array<{ value: AdminRefundStatus | 'ALL'; label: string }> = [
  { value: 'NEEDS_MANUAL', label: 'Cần hoàn tay' },
  { value: 'ALL', label: 'Tất cả' },
  { value: 'FAILED', label: 'Đang thử lại' },
  { value: 'UNKNOWN', label: 'Chưa rõ' },
  { value: 'SUCCEEDED', label: 'Đã hoàn' },
  { value: 'MANUAL_DONE', label: 'Đã hoàn tay' },
];
const KEY = ['admin', 'refunds'] as const;

/**
 * Quản trị › Hoàn tiền (REF-01, FINANCE). Hệ thống tự gửi lệnh hoàn và thử lại; khoản lỗi đủ số lần thì
 * admin chuyển khoản tay cho người mua, nhập mã giao dịch và ảnh biên lai.
 */
export default function RefundsScreen() {
  const [status, setStatus] = useState<AdminRefundStatus | 'ALL'>('NEEDS_MANUAL');
  const [manual, setManual] = useState<AdminRefund | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Hoàn tiền' }} />
      <AdminList<AdminRefund>
        queryKey={KEY}
        path={`${API.payment}/admin/refunds`}
        query={{ status: status === 'ALL' ? undefined : status }}
        keyOf={(r) => r.id}
        emptyIcon="cash-outline"
        emptyTitle={
          status === 'NEEDS_MANUAL' ? 'Không có khoản nào cần hoàn tay' : 'Chưa có khoản hoàn nào'
        }
        header={
          <>
            <View style={{ backgroundColor: colors.card, paddingHorizontal: 12, paddingTop: 10 }}>
              <T variant="caption">
                Lệnh hoàn tự gửi qua cổng và thử lại theo lịch. Chỉ khoản ở mục Cần hoàn tay mới
                phải xử lý: chuyển khoản cho người mua rồi nhập chứng từ.
              </T>
            </View>
            <Tabs value={status} onChange={setStatus} options={TABS} />
          </>
        }
        renderItem={(r) => (
          <Card style={{ gap: 4 }}>
            <Row between>
              <Pressable onPress={() => router.push(`/admin/orders/${r.orderId}`)}>
                <T bold color={colors.info}>
                  {r.shopOrderCode ?? r.orderCode ?? r.orderId}
                </T>
              </Pressable>
              <T bold>{formatMoney(r.amount)}</T>
            </Row>
            <T variant="caption">
              {REFUND_REASON[r.reason]} ·{' '}
              {r.method === 'BANK_TRANSFER'
                ? 'Chuyển khoản tay'
                : `${r.gateway === 'MOCK' ? 'MÔ PHỎNG' : 'VNPay'} ${r.paymentRef ?? ''}`}
            </T>
            {r.bankAccount ? (
              <T variant="caption">
                Chuyển tới: {r.bankAccount.bankName} · {r.bankAccount.accountNumber} ·{' '}
                {r.bankAccount.accountName}
              </T>
            ) : null}
            <T variant="caption">
              Tạo {formatDateTime(r.createdAt)} · đã thử {r.tries} lần
              {r.transferCode ? ` · Mã GD ${r.transferCode}` : ''}
            </T>
            {r.lastError && r.status !== 'SUCCEEDED' && r.status !== 'MANUAL_DONE' ? (
              <T variant="caption" color={colors.danger}>
                Lỗi gần nhất: {r.lastError}
              </T>
            ) : null}
            <Row between>
              <Badge label={REFUND_STATUS[r.status].label} tone={REFUND_STATUS[r.status].tone} />
              {r.status === 'NEEDS_MANUAL' ? (
                <Button title="Hoàn tay" small onPress={() => setManual(r)} />
              ) : r.hasReceipt ? (
                <Button title="Biên lai" variant="ghost" small onPress={() => setReceipt(r.id)} />
              ) : null}
            </Row>
          </Card>
        )}
      />
      <ManualSheet refund={manual} onClose={() => setManual(null)} />
      <Sheet visible={!!receipt} onClose={() => setReceipt(null)} title="Biên lai">
        {receipt ? (
          <PrivateImage path={`${API.payment}/admin/refunds/${receipt}/receipt`} size={280} />
        ) : null}
      </Sheet>
    </RequirePermission>
  );
}

/** Hoàn tay: nhập mã giao dịch, ảnh biên lai, ghi chú */
function ManualSheet({ refund, onClose }: { refund: AdminRefund | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [transferCode, setTransferCode] = useState('');
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState<{ key: string; uri: string } | null>(null);
  useEffect(() => {
    if (refund) {
      setTransferCode('');
      setNote('');
      setReceipt(null);
    }
  }, [refund]);

  const manual = useMutation({
    mutationFn: ({ id, receiptKey }: { id: string; receiptKey: string }) =>
      api<AdminRefund>(`${API.payment}/admin/refunds/${id}/manual`, {
        method: 'POST',
        body: { transferCode: transferCode.trim(), receiptKey, note: note.trim() || undefined },
      }),
    onSuccess: () => {
      notify('Đã ghi nhận hoàn tay.');
      void qc.invalidateQueries({ queryKey: KEY });
      onClose();
    },
    onError: notifyError,
  });
  const busy = manual.isPending;
  const save = () => {
    if (refund && receipt) manual.mutate({ id: refund.id, receiptKey: receipt.key });
  };

  return (
    <Sheet
      visible={!!refund}
      onClose={() => !busy && onClose()}
      title={`Hoàn tay ${refund ? formatMoney(refund.amount) : ''}`}
      footer={
        <Button
          title="Xác nhận đã hoàn"
          loading={busy}
          disabled={transferCode.trim().length < 3 || !receipt}
          onPress={save}
        />
      }
    >
      <View style={{ gap: 12 }}>
        <T muted>
          Chuyển khoản cho người mua của đơn {refund?.shopOrderCode ?? refund?.orderCode} trước, rồi
          nhập mã giao dịch và ảnh biên lai. Thao tác được ghi nhật ký.
        </T>
        <Field
          label="Mã giao dịch chuyển khoản"
          value={transferCode}
          onChangeText={setTransferCode}
          maxLength={60}
          placeholder="Ví dụ FT26101100012345"
          autoCapitalize="characters"
        />
        <ReceiptPicker
          uploadPath={`${API.payment}/admin/uploads/refund-receipt`}
          value={receipt}
          onChange={setReceipt}
        />
        <Field
          label="Ghi chú (không bắt buộc)"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
          placeholder="Chuyển vào tài khoản nào, ai chuyển…"
        />
      </View>
    </Sheet>
  );
}
