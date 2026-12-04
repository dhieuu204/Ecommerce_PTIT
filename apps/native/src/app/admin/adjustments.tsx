import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Chip,
  Field,
  notify,
  notifyError,
  Row,
  SelectField,
  Sheet,
  T,
  type Tone,
  MoneyRow,
} from '@/components/ui';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { AdminList, FilterChips, MoneyField } from '@/features/admin/parts';
import type { Adjustment, AdjustmentStatus, ShopOrderMoney } from '@/lib/after-sales-types';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { BANKS } from '@/lib/banks';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors } from '@/theme';

const KEY = ['admin', 'adjustments'] as const;

const STATUS: Record<AdjustmentStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ admin khác duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã duyệt, đang thực thi', tone: 'info' },
  REJECTED: { label: 'Không duyệt', tone: 'neutral' },
  EXECUTED: { label: 'Đã thực thi', tone: 'success' },
  FAILED: { label: 'Không thực thi được', tone: 'danger' },
};

/**
 * Quản trị › Điều chỉnh ví (DIS-02, FINANCE): ngoại lệ sau khi tiền đã khả dụng hoặc đã chi.
 * Một admin lập đề nghị cho một đơn con, một admin KHÁC duyệt; payment-service thực thi tất cả hoặc không.
 */
export default function AdjustmentsScreen() {
  const me = useCurrentUser();
  const qc = useQueryClient();
  const [status, setStatus] = useState<AdjustmentStatus | 'ALL'>('ALL');
  const [creating, setCreating] = useState(false);
  const [reviewing, setReviewing] = useState<Adjustment | null>(null);
  const [rejecting, setRejecting] = useState<Adjustment | null>(null);
  const rejectReasons = useReasonLabels('ADJUSTMENT_REJECT');
  const [busy, setBusy] = useState(false);

  async function decide(a: Adjustment, decision: 'APPROVE' | 'REJECT', reason?: string) {
    setBusy(true);
    try {
      await api<Adjustment>(`${API.approval}/admin/adjustments/${a.id}/decision`, {
        method: 'POST',
        body: { decision, reason },
      });
      void qc.invalidateQueries({ queryKey: KEY });
      notify(
        decision === 'APPROVE'
          ? 'Đã duyệt, hệ thống đang thực hiện điều chỉnh.'
          : 'Đã không duyệt.',
      );
      setReviewing(null);
      setRejecting(null);
      // Chờ payment-service báo kết quả thực thi
      if (decision === 'APPROVE')
        setTimeout(() => void qc.invalidateQueries({ queryKey: KEY }), 4000);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Điều chỉnh sau giải ngân' }} />
      <AdminList<Adjustment>
        queryKey={KEY}
        path={`${API.approval}/admin/adjustments`}
        query={{ status: status === 'ALL' ? undefined : status }}
        keyOf={(a) => a.id}
        emptyIcon="scale-outline"
        emptyTitle="Chưa có đề nghị điều chỉnh"
        header={
          <>
            <View style={{ backgroundColor: colors.card, padding: 12, gap: 8 }}>
              <T variant="caption">
                Dùng khi phát hiện sai sót sau khi tiền đã khả dụng hoặc đã chi: cộng/trừ ví seller,
                hoàn thêm cho người mua bằng chuyển khoản. Không sửa lịch sử cũ; trừ ví chỉ khi số
                dư khả dụng còn đủ.
              </T>
              <Button title="Lập đề nghị" icon="add" small onPress={() => setCreating(true)} />
            </View>
            <FilterChips
              value={status}
              onChange={setStatus}
              options={(
                ['ALL', 'PENDING', 'APPROVED', 'EXECUTED', 'FAILED', 'REJECTED'] as const
              ).map((s) => ({
                value: s,
                label: s === 'ALL' ? 'Tất cả' : STATUS[s].label,
              }))}
            />
          </>
        }
        renderItem={(a) => {
          const st = STATUS[a.status];
          const mine = a.createdById === me?.id;
          // Người mua của đơn không được duyệt (backend cũng chặn): ẩn nút, ghi rõ lý do
          const involved = a.buyer.id === me?.id;
          return (
            <Card style={{ gap: 4 }}>
              <Row between>
                <T bold style={{ flex: 1 }}>
                  {a.shopOrderCode} · {a.shop.name}
                </T>
                <Badge label={st.label} tone={st.tone} />
              </Row>
              <T>
                {a.sellerChange !== 0
                  ? `${a.sellerChange > 0 ? 'Cộng' : 'Trừ'} ví seller ${formatMoney(Math.abs(a.sellerChange))}`
                  : ''}
                {a.sellerChange !== 0 && a.buyerRefund > 0 ? ' · ' : ''}
                {a.buyerRefund > 0 ? `Hoàn thêm người mua ${formatMoney(a.buyerRefund)}` : ''}
              </T>
              <T variant="caption">
                {a.reason} · lập bởi {a.createdByName} {formatDateTime(a.createdAt)}
                {a.decidedByName
                  ? ` · ${a.status === 'REJECTED' ? 'không duyệt' : 'duyệt'} bởi ${a.decidedByName}`
                  : ''}
              </T>
              {a.executionNote ? (
                <T variant="caption" color={a.status === 'FAILED' ? colors.danger : colors.muted}>
                  {a.executionNote}
                </T>
              ) : null}
              {a.status === 'PENDING' && !mine && !involved ? (
                <Row>
                  <Button
                    title="Không duyệt"
                    variant="outline"
                    small
                    flex
                    onPress={() => setRejecting(a)}
                  />
                  <Button title="Duyệt" small flex onPress={() => setReviewing(a)} />
                </Row>
              ) : null}
              {a.status === 'PENDING' && (mine || involved) ? (
                <T variant="caption" color={colors.warning}>
                  {mine
                    ? 'Chờ admin tài chính khác duyệt'
                    : 'Bạn là người mua của đơn này nên không được duyệt'}
                </T>
              ) : null}
            </Card>
          );
        }}
      />
      <CreateSheet visible={creating} onClose={() => setCreating(false)} />
      <Sheet
        visible={!!reviewing}
        onClose={() => !busy && setReviewing(null)}
        title={`Duyệt điều chỉnh đơn ${reviewing?.shopOrderCode ?? ''}?`}
        footer={
          <Button
            title="Duyệt"
            loading={busy}
            onPress={() => reviewing && void decide(reviewing, 'APPROVE')}
          />
        }
      >
        {reviewing ? (
          <View style={{ gap: 8 }}>
            <T muted>{reviewing.reason}</T>
            <MoneyRow
              label={reviewing.sellerChange < 0 ? 'Trừ ví seller' : 'Cộng ví seller'}
              value={Math.abs(reviewing.sellerChange)}
            />
            <MoneyRow label="Hoàn thêm cho người mua" value={reviewing.buyerRefund} />
            {reviewing.bankAccount ? (
              <T variant="caption">
                Chuyển tới {reviewing.bankAccount.bankName} · {reviewing.bankAccount.accountNumber}{' '}
                · {reviewing.bankAccount.accountName}
              </T>
            ) : null}
          </View>
        ) : null}
      </Sheet>
      <ReasonSheet
        visible={!!rejecting}
        title="Không duyệt đề nghị?"
        reasons={rejectReasons}
        okText="Không duyệt"
        danger
        loading={busy}
        onSubmit={(r) => rejecting && void decide(rejecting, 'REJECT', r)}
        onClose={() => setRejecting(null)}
      />
    </RequirePermission>
  );
}

/** Lập đề nghị: tra đơn con theo mã (xem tiền ở payment-service) rồi nhập số tiền và lý do */
function CreateSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [money, setMoney] = useState<ShopOrderMoney | null>(null);
  const [looking, setLooking] = useState(false);
  const [direction, setDirection] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [seller, setSeller] = useState<number | null>(null);
  const [refund, setRefund] = useState<number | null>(null);
  const [bank, setBank] = useState({ bankName: '', accountNumber: '', accountName: '' });
  const [reason, setReason] = useState('');
  const [requestKey, setRequestKey] = useState(() => Crypto.randomUUID());
  const [busy, setBusy] = useState(false);

  function reset() {
    setCode('');
    setMoney(null);
    setSeller(null);
    setRefund(null);
    setReason('');
    setBank({ bankName: '', accountNumber: '', accountName: '' });
    setRequestKey(Crypto.randomUUID());
  }

  async function lookup() {
    setLooking(true);
    try {
      setMoney(
        await api<ShopOrderMoney>(
          `${API.payment}/admin/shop-orders/${encodeURIComponent(code.trim())}/money`,
        ),
      );
    } catch (e) {
      setMoney(null);
      if (e instanceof ApiError && e.status === 404) notify('Không tìm thấy đơn con.');
      else notifyError(e);
    } finally {
      setLooking(false);
    }
  }

  const valid =
    !!money &&
    ((seller ?? 0) > 0 || (refund ?? 0) > 0) &&
    reason.trim().length >= 10 &&
    (!refund ||
      (!!bank.bankName && /^\d{6,20}$/.test(bank.accountNumber) && !!bank.accountName.trim()));

  async function create() {
    if (!money) return;
    if (!valid) return notify('Điền đủ thông tin.');
    setBusy(true);
    try {
      await api<Adjustment>(`${API.approval}/admin/adjustments`, {
        method: 'POST',
        idempotencyKey: requestKey,
        body: {
          shopOrderCode: money.shopOrderCode,
          sellerChange: (seller ?? 0) * (direction === 'DEBIT' ? -1 : 1),
          buyerRefund: refund ?? 0,
          ...(refund ? { bankAccount: bank } : {}),
          reason: reason.trim(),
        },
      });
      void qc.invalidateQueries({ queryKey: KEY });
      notify('Đã lập đề nghị, chờ một admin tài chính khác duyệt.');
      reset();
      onClose();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        if (busy) return;
        reset();
        onClose();
      }}
      title="Lập đề nghị điều chỉnh"
      footer={
        <Button
          title="Lập đề nghị"
          loading={busy}
          disabled={!valid}
          onPress={() => void create()}
        />
      }
    >
      <View style={{ gap: 10 }}>
        <T muted>
          Đề nghị cần một admin tài chính khác duyệt. Người mua, chủ shop của đơn không được lập hay
          duyệt.
        </T>
        <Row>
          <View style={{ flex: 1 }}>
            <Field
              placeholder="Mã đơn con, ví dụ 261015ABC123-1"
              value={code}
              autoCapitalize="characters"
              onChangeText={(v) => {
                setCode(v);
                // Đổi mã thì kết quả tra cứu cũ không còn đúng: bắt tra lại trước khi lập
                setMoney(null);
              }}
            />
          </View>
          <Button
            title="Tra"
            icon="search"
            variant="outline"
            loading={looking}
            disabled={code.trim().length < 8}
            onPress={() => void lookup()}
          />
        </Row>
        {money ? (
          <T variant="caption" color={colors.info}>
            Đơn {money.shopOrderCode} ({money.paymentMethod === 'COD' ? 'COD' : 'VNPay'}) · người
            mua đã trả {formatMoney(money.buyerPaid)}, đã hoàn {formatMoney(money.refunded)} ·
            seller nhận {formatMoney(money.sellerReceives)} · ví khả dụng{' '}
            {formatMoney(money.wallet.available)}
          </T>
        ) : null}
        <Row gap={6}>
          {(
            [
              ['DEBIT', 'Trừ ví seller'],
              ['CREDIT', 'Cộng ví seller'],
            ] as const
          ).map(([v, label]) => (
            <Chip key={v} label={label} active={direction === v} onPress={() => setDirection(v)} />
          ))}
        </Row>
        <MoneyField
          label="Cộng/trừ ví seller"
          value={seller}
          onChange={setSeller}
          hint="0 = không đổi ví"
        />
        <MoneyField
          label="Hoàn thêm cho người mua"
          value={refund}
          onChange={setRefund}
          hint="0 = không hoàn"
        />
        {refund ? (
          <>
            <SelectField
              label="Ngân hàng"
              value={bank.bankName || null}
              searchable
              options={BANKS.map((b) => ({ value: b as string, label: b }))}
              onChange={(v) => setBank((b) => ({ ...b, bankName: v }))}
            />
            <Field
              label="Số tài khoản"
              keyboardType="number-pad"
              value={bank.accountNumber}
              onChangeText={(v) => setBank((b) => ({ ...b, accountNumber: v.replace(/\D/g, '') }))}
              maxLength={20}
            />
            <Field
              label="Tên chủ tài khoản"
              autoCapitalize="characters"
              value={bank.accountName}
              onChangeText={(v) => setBank((b) => ({ ...b, accountName: v }))}
            />
          </>
        ) : null}
        <Field
          label="Lý do, căn cứ điều chỉnh"
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={500}
          hint={`${reason.trim().length}/500 · tối thiểu 10 ký tự`}
        />
      </View>
    </Sheet>
  );
}
