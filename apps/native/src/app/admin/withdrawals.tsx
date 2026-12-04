import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Divider,
  ErrorState,
  Field,
  Loading,
  MoneyRow,
  notify,
  notifyError,
  Row,
  Sheet,
  StatTile,
  T,
  Tabs,
  type Tone,
} from '@/components/ui';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { PrivateImage } from '@/components/private-image';
import { AdminList, FilterChips, ReceiptPicker } from '@/features/admin/parts';
import type {
  AdminWallet,
  AdminWithdrawalPage,
  Withdrawal,
  WithdrawalApproval,
  WithdrawalStatus,
} from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors } from '@/theme';

const KEY = ['admin', 'withdrawals'] as const;
type Tab = 'APPROVE' | 'PAY' | 'HISTORY';

const WITHDRAWAL_STATUS: Record<WithdrawalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ sàn duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã duyệt, chờ chuyển khoản', tone: 'info' },
  PAID: { label: 'Đã chuyển khoản', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
  FAILED: { label: 'Chuyển khoản lỗi', tone: 'danger' },
};

const TX_LABEL: Record<string, string> = {
  HELD: 'Tiền đơn vào ví',
  RELEASED: 'Đang giữ → khả dụng',
  REVERSED: 'Trừ lại',
  COMPENSATION: 'Đền sự cố',
  RETURN_DEDUCTED: 'Trừ do trả hàng',
  LOCKED: 'Khóa cho yêu cầu rút',
  UNLOCKED: 'Mở khóa',
  WITHDRAWN: 'Đã chi',
  ADJUSTMENT: 'Điều chỉnh',
};

/**
 * Quản trị › Rút tiền (FIN-05, FIN-06, FINANCE): duyệt yêu cầu (approval-service), chuyển khoản và nhập chứng từ
 * (payment-service), lịch sử chi trả kèm tổng tiền để đối soát. Chủ shop không tự duyệt, không tự chi cho shop mình.
 */
export default function WithdrawalsScreen() {
  const [tab, setTab] = useState<Tab>('APPROVE');
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Rút tiền của seller' }} />
      <View style={{ flex: 1 }}>
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'APPROVE', label: 'Chờ duyệt' },
            { value: 'PAY', label: 'Chờ chuyển khoản' },
            { value: 'HISTORY', label: 'Lịch sử chi trả' },
          ]}
        />
        {tab === 'APPROVE' ? <ApprovalList /> : <PayoutList key={tab} mode={tab} />}
      </View>
    </RequirePermission>
  );
}

// ----- duyệt (approval-service) -----

function ApprovalList() {
  const qc = useQueryClient();
  const me = useCurrentUser();
  const [open, setOpen] = useState<WithdrawalApproval | null>(null);
  const [rejecting, setRejecting] = useState<WithdrawalApproval | null>(null);
  const rejectReasons = useReasonLabels('WITHDRAWAL_REJECT');
  const [busy, setBusy] = useState(false);

  async function decide(a: WithdrawalApproval, decision: 'APPROVE' | 'REJECT', reason?: string) {
    setBusy(true);
    try {
      await api<WithdrawalApproval>(`${API.approval}/admin/withdrawal-approvals/${a.id}/decision`, {
        method: 'POST',
        body: { decision, reason },
      });
      void qc.invalidateQueries({ queryKey: KEY });
      setOpen(null);
      setRejecting(null);
      notify(
        decision === 'APPROVE'
          ? 'Đã duyệt. Yêu cầu sang tab Chờ chuyển khoản sau vài giây.'
          : 'Đã từ chối, tiền được mở khóa cho seller.',
      );
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AdminList<WithdrawalApproval>
        queryKey={[...KEY, 'approvals']}
        path={`${API.approval}/admin/withdrawal-approvals`}
        query={{ status: 'PENDING' }}
        keyOf={(a) => a.id}
        emptyIcon="business-outline"
        emptyTitle="Không có yêu cầu rút chờ duyệt"
        header={
          <View style={{ backgroundColor: colors.card, paddingHorizontal: 12, paddingBottom: 10 }}>
            <T variant="caption">
              Mọi yêu cầu rút đều cần duyệt. Sau khi duyệt, chuyển khoản ngoài hệ thống rồi nhập mã
              giao dịch và ảnh biên lai; chỉ khi đó tiền mới ghi là đã chi.
            </T>
          </View>
        }
        renderItem={(a) => (
          <Card style={{ gap: 4 }}>
            <T bold>
              {a.ownerType === 'AFFILIATE' ? 'CTV ' : ''}
              {a.displayName} · {formatMoney(a.amount)}
            </T>
            <T variant="caption">
              Chủ shop {a.owner.name} · {a.bankAccount.bankName} {a.bankAccount.accountNumberMasked}{' '}
              · gửi {formatDateTime(a.requestedAt)}
            </T>
            {a.owner.id === me?.id ? (
              <T variant="caption" color={colors.warning}>
                Shop của bạn: nhờ admin tài chính khác duyệt
              </T>
            ) : (
              <Button
                title="Xem nguồn tiền và duyệt"
                variant="outline"
                small
                onPress={() => setOpen(a)}
              />
            )}
          </Card>
        )}
      />
      <Sheet
        visible={!!open}
        onClose={() => !busy && setOpen(null)}
        title={open ? `Duyệt rút ${formatMoney(open.amount)} của ${open.displayName}?` : ''}
        footer={
          open ? (
            <Row>
              <Button
                title="Từ chối yêu cầu"
                variant="outline"
                flex
                disabled={busy}
                onPress={() => {
                  setRejecting(open);
                  setOpen(null);
                }}
              />
              <Button
                title="Duyệt"
                flex
                loading={busy}
                onPress={() => void decide(open, 'APPROVE')}
              />
            </Row>
          ) : undefined
        }
      >
        {open ? (
          <View style={{ gap: 10 }}>
            <T muted>Kiểm tra nguồn tiền (các khoản đã vào ngăn khả dụng) trước khi duyệt.</T>
            <WalletSource
              path={
                open.ownerType === 'SHOP'
                  ? `shops/${open.shopId}/wallet`
                  : `affiliates/${open.affiliateId}/wallet`
              }
            />
            <T variant="caption">
              Tài khoản nhận: {open.bankAccount.bankName} · {open.bankAccount.accountNumberMasked} ·{' '}
              {open.bankAccount.accountName}
            </T>
          </View>
        ) : null}
      </Sheet>
      <ReasonSheet
        visible={!!rejecting}
        title="Từ chối yêu cầu rút?"
        description="Tiền được mở khóa, trở lại ngăn khả dụng của seller."
        reasons={rejectReasons}
        okText="Từ chối"
        danger
        loading={busy}
        onSubmit={(reason) => rejecting && void decide(rejecting, 'REJECT', reason)}
        onClose={() => setRejecting(null)}
      />
    </>
  );
}

/** Nguồn tiền của shop: số dư 3 ngăn và các biến động ví gần nhất (payment-service) */
/** Ví nguồn của yêu cầu rút: ví shop hoặc ví cộng tác viên (AFF), `path` theo loại chủ ví */
function WalletSource({ path }: { path: string }) {
  const q = useQuery({
    queryKey: [...KEY, 'wallet', path],
    queryFn: () => api<AdminWallet>(`${API.payment}/admin/${path}`),
  });
  if (q.isPending) return <Loading full={false} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const w = q.data;
  return (
    <View style={{ gap: 8 }}>
      <Row wrap>
        <StatTile label="Đang giữ" value={formatMoney(w.pending)} />
        <StatTile label="Khả dụng" value={formatMoney(w.available)} tone="success" />
        <StatTile label="Đang khóa" value={formatMoney(w.locked)} />
      </Row>
      <T variant="label">Biến động gần đây</T>
      {w.recentTransactions.map((t) => (
        <Row key={t.id} between>
          <T variant="caption" style={{ flex: 1 }}>
            {TX_LABEL[t.type] ?? t.type}
            {t.shopOrderCode ? ` · ${t.shopOrderCode}` : ''} · {formatDateTime(t.createdAt)}
          </T>
          <T variant="caption">{formatMoney(t.amount)}</T>
        </Row>
      ))}
    </View>
  );
}

// ----- chi trả (payment-service) -----

function PayoutList({ mode }: { mode: 'PAY' | 'HISTORY' }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<WithdrawalStatus | 'ALL'>('ALL');
  const [paying, setPaying] = useState<Withdrawal | null>(null);
  const [failing, setFailing] = useState<Withdrawal | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const filter = mode === 'PAY' ? 'APPROVED' : status === 'ALL' ? undefined : status;
  // Tổng số yêu cầu và tổng tiền theo bộ lọc (để đối soát)
  const summary = useQuery({
    queryKey: [...KEY, 'payouts', 'summary', filter],
    queryFn: () =>
      api<AdminWithdrawalPage>(`${API.payment}/admin/withdrawals`, {
        query: { status: filter, page: 1, pageSize: 1 },
      }),
  });

  async function markFailed(reason: string) {
    if (!failing) return;
    setBusy(true);
    try {
      await api(`${API.payment}/admin/withdrawals/${failing.id}/failed`, {
        method: 'POST',
        body: { reason },
      });
      void qc.invalidateQueries({ queryKey: KEY });
      notify('Đã ghi chuyển khoản lỗi, tiền được mở khóa cho seller.');
      setFailing(null);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AdminList<Withdrawal>
        queryKey={[...KEY, 'payouts', mode]}
        path={`${API.payment}/admin/withdrawals`}
        query={{ status: filter }}
        keyOf={(w) => w.id}
        emptyIcon="business-outline"
        emptyTitle={
          mode === 'PAY' ? 'Không có yêu cầu chờ chuyển khoản' : 'Chưa có yêu cầu rút nào'
        }
        header={
          mode === 'HISTORY' ? (
            <>
              <FilterChips
                value={status}
                onChange={setStatus}
                options={(
                  ['ALL', 'PENDING', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED', 'FAILED'] as const
                ).map((s) => ({
                  value: s,
                  label: s === 'ALL' ? 'Tất cả' : WITHDRAWAL_STATUS[s].label,
                }))}
              />
              {summary.data ? (
                <View
                  style={{ backgroundColor: colors.card, paddingHorizontal: 12, paddingBottom: 8 }}
                >
                  <T variant="caption">
                    Tổng {formatMoney(summary.data.totalAmount)} ({summary.data.total} yêu cầu)
                  </T>
                </View>
              ) : null}
            </>
          ) : undefined
        }
        renderItem={(w) => {
          const st = WITHDRAWAL_STATUS[w.status];
          return (
            <Card style={{ gap: 4 }}>
              <Row between>
                <T bold style={{ flex: 1 }}>
                  {w.ownerType === 'AFFILIATE' ? 'CTV ' : ''}
                  {w.displayName} · {formatMoney(w.amount)}
                </T>
                <Badge label={st.label} tone={st.tone} />
              </Row>
              <T variant="caption">
                Chuyển tới: {w.bankAccount.bankName} · {w.bankAccount.accountNumber} ·{' '}
                {w.bankAccount.accountName}
              </T>
              <T variant="caption">
                Gửi {formatDateTime(w.createdAt)}
                {w.decidedByName
                  ? ` · ${w.status === 'REJECTED' ? 'từ chối' : 'duyệt'} bởi ${w.decidedByName}`
                  : ''}
                {w.paidAt
                  ? ` · chi lúc ${formatDateTime(w.paidAt)} bởi ${w.paidByName}, mã GD ${w.transferCode}`
                  : ''}
                {w.reason ? ` · ${w.reason}` : ''}
              </T>
              <Row wrap>
                {w.status === 'APPROVED' ? (
                  <>
                    <Button
                      title="Chuyển lỗi"
                      variant="outline"
                      small
                      onPress={() => setFailing(w)}
                    />
                    <Button title="Đã chuyển khoản" small onPress={() => setPaying(w)} />
                  </>
                ) : null}
                {w.hasReceipt ? (
                  <Button title="Biên lai" variant="ghost" small onPress={() => setReceipt(w.id)} />
                ) : null}
              </Row>
            </Card>
          );
        }}
      />
      <PaidSheet withdrawal={paying} onClose={() => setPaying(null)} />
      <ReasonSheet
        visible={!!failing}
        title="Chuyển khoản không thành công?"
        description="Tiền được mở khóa đúng một lần, trở lại ngăn khả dụng; seller gửi yêu cầu mới."
        required
        quick={['Ngân hàng trả lại vì sai tên tài khoản', 'Tài khoản nhận bị khóa']}
        okText="Ghi chuyển lỗi"
        danger
        loading={busy}
        onSubmit={(r) => void markFailed(r)}
        onClose={() => setFailing(null)}
      />
      <Sheet visible={!!receipt} onClose={() => setReceipt(null)} title="Biên lai">
        {receipt ? (
          <PrivateImage path={`${API.payment}/admin/withdrawals/${receipt}/receipt`} size={280} />
        ) : null}
      </Sheet>
    </>
  );
}

/** Nhập mã giao dịch + ảnh biên lai sau khi đã chuyển khoản cho seller */
function PaidSheet({
  withdrawal: w,
  onClose,
}: {
  withdrawal: Withdrawal | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [transferCode, setTransferCode] = useState('');
  const [receipt, setReceipt] = useState<{ key: string; uri: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (w) {
      setTransferCode('');
      setReceipt(null);
    }
  }, [w]);

  async function save() {
    if (!w) return;
    if (transferCode.trim().length < 3 || !receipt)
      return notify('Nhập mã giao dịch và tải ảnh biên lai.');
    setBusy(true);
    try {
      await api(`${API.payment}/admin/withdrawals/${w.id}/paid`, {
        method: 'POST',
        body: { transferCode: transferCode.trim(), receiptKey: receipt.key },
      });
      void qc.invalidateQueries({ queryKey: KEY });
      notify('Đã ghi đã chi cho seller.');
      onClose();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={!!w}
      onClose={() => !busy && onClose()}
      title={`Ghi đã chuyển ${formatMoney(w?.amount ?? 0)} cho ${w?.displayName ?? ''}`}
      footer={<Button title="Ghi đã chi" loading={busy} onPress={() => void save()} />}
    >
      {w ? (
        <View style={{ gap: 10 }}>
          <T muted>
            Chỉ ghi sau khi đã chuyển khoản thành công. Không chắc kết quả thì kiểm tra sao kê
            trước, không chuyển lại.
          </T>
          <MoneyRow label="Số tiền" value={w.amount} strong />
          <T>
            {w.bankAccount.bankName} · <T bold>{w.bankAccount.accountNumber}</T> ·{' '}
            {w.bankAccount.accountName}
          </T>
          <Divider />
          <Field
            label="Mã giao dịch chuyển khoản"
            value={transferCode}
            maxLength={60}
            onChangeText={setTransferCode}
            autoCapitalize="characters"
          />
          <ReceiptPicker
            uploadPath={`${API.payment}/admin/uploads/payout-receipt`}
            value={receipt}
            onChange={setReceipt}
          />
        </View>
      ) : null}
    </Sheet>
  );
}
