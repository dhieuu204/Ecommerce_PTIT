/**
 * Phần ví dùng chung của shop (FIN-01, FIN-02, FIN-04) và cộng tác viên (AFF-05), như WalletScope/Balances/
 * HistoryList/WithdrawalsList/WithdrawDialog của apps/web/src/pages/seller/finance.tsx: cùng ví 3 ngăn, khác
 * đường dẫn API, khóa dữ liệu và tài khoản nhận tiền.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router, type Href } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  Row,
  T,
} from '@/components/ui';
import { BUCKET, TX_TYPE, WITHDRAWAL_STATUS } from '@/features/seller/labels';
import { ConfirmSheet, NumberField } from '@/features/seller/ui';
import type { Withdrawal } from '@/lib/after-sales-types';
import { api } from '@/lib/api';
import type { Wallet, WalletTransaction } from '@/lib/finance-types';
import { formatDateTime, formatMoney, maskAccount } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { errorMessage } from '@/lib/query';
import { colors, radius } from '@/theme';

export interface WalletScope {
  /** Ví dụ `${API.payment}/shops/me` */
  base: string;
  queryKey: readonly string[];
  /** Màn đơn con; null khi người xem không mở được đơn (CTV) */
  orderHref: ((shopOrderId: string) => Href) | null;
}

export interface Payee {
  account: { bankName: string; accountNumber: string; accountName: string } | null | undefined;
  loading: boolean;
  /** Ví dụ "theo hồ sơ shop" */
  source: string;
  /** Hướng dẫn đổi tài khoản và màn để đổi */
  changeLabel: string;
  changeHref: Href;
}

/** Số dư 3 ngăn và nút Rút tiền; `blockedReason`: lý do chưa rút được (CTV bị khóa) */
export function Balances({
  wallet: w,
  blockedReason,
  onWithdraw,
  onOpenWithdrawals,
}: {
  wallet: Wallet;
  blockedReason?: string;
  onWithdraw: () => void;
  onOpenWithdrawals: () => void;
}) {
  const canWithdraw = !blockedReason && !w.openWithdrawal && w.available >= w.withdrawMin;
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{ backgroundColor: colors.primary, borderRadius: radius.lg, padding: 16, gap: 8 }}
      >
        <Row gap={6}>
          <Ionicons name="wallet-outline" size={18} color={colors.onPrimary} />
          <T color={colors.onPrimary}>Số dư khả dụng</T>
        </Row>
        <T variant="title" color={colors.onPrimary} style={{ fontSize: 28 }}>
          {formatMoney(w.available)}
        </T>
        {w.openWithdrawal ? (
          <Pressable onPress={onOpenWithdrawals}>
            <T color={colors.onPrimary} style={{ textDecorationLine: 'underline' }}>
              Đang có yêu cầu rút {formatMoney(w.openWithdrawal.amount)} (
              {WITHDRAWAL_STATUS[w.openWithdrawal.status].label.toLowerCase()})
            </T>
          </Pressable>
        ) : (
          <Row gap={10} wrap>
            <Button
              small
              variant="secondary"
              icon="cash-outline"
              title="Rút tiền"
              disabled={!canWithdraw}
              onPress={onWithdraw}
            />
            {!canWithdraw ? (
              <T variant="caption" color={colors.onPrimary}>
                {blockedReason ?? `Rút tối thiểu ${formatMoney(w.withdrawMin)} mỗi lần`}
              </T>
            ) : null}
          </Row>
        )}
      </View>
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Card style={{ flex: 1, gap: 4 }}>
          <Row gap={6}>
            <Ionicons name="hourglass-outline" size={16} color={colors.primary} />
            <T variant="caption">Đang giữ</T>
          </Row>
          <T variant="subtitle">{formatMoney(w.pending)}</T>
          <Divider />
          <T variant="caption">Chờ đơn hoàn tất: {formatMoney(w.pendingWaitingCompletion)}</T>
          <T variant="caption">Chờ đối soát COD với GHN: {formatMoney(w.pendingWaitingCod)}</T>
          {w.pendingWaitingReturn > 0 ? (
            <T variant="caption">
              Chờ xử lý yêu cầu trả hàng: {formatMoney(w.pendingWaitingReturn)}
            </T>
          ) : null}
        </Card>
        {w.locked > 0 ? (
          <Card style={{ flex: 1, gap: 4 }}>
            <Row gap={6}>
              <Ionicons name="lock-closed-outline" size={16} color={colors.muted} />
              <T variant="caption">Đang khóa</T>
            </Row>
            <T variant="subtitle">{formatMoney(w.locked)}</T>
            <Divider />
            <T variant="caption">Tiền của yêu cầu rút đang chờ sàn xử lý.</T>
          </Card>
        ) : null}
      </Row>
    </View>
  );
}

/** Lịch sử biến động ví: mỗi lần tiền vào, chuyển ngăn hay bị trừ */
export function HistoryList({
  scope,
  header,
  onRefreshWallet,
}: {
  scope: WalletScope;
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const list = usePagedList<WalletTransaction>(
    [...scope.queryKey, 'transactions'],
    `${scope.base}/wallet/transactions`,
  );
  return (
    <FlatList
      data={list.items}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }}
      onEndReached={list.loadMore}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => {
        void list.refetch();
        onRefreshWallet();
      }}
      ListHeaderComponent={header}
      ListEmptyComponent={
        list.isPending ? (
          <Loading full={false} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <EmptyState
            icon="wallet-outline"
            title="Ví chưa có biến động"
            description="Mỗi lần tiền vào, chuyển ngăn hay bị trừ lại đều ghi một dòng ở đây."
          />
        )
      }
      renderItem={({ item: t }) => {
        const type = TX_TYPE[t.type];
        const into = t.toBucket && !t.fromBucket;
        const out = t.fromBucket && !t.toBucket;
        const tone = out ? colors.danger : into ? colors.success : colors.primary;
        return (
          <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: radius.round,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: out
                  ? colors.dangerSoft
                  : into
                    ? colors.successSoft
                    : colors.primarySoft,
              }}
            >
              <Ionicons name={type.icon} size={18} color={tone} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold>{type.label}</T>
              <T variant="caption">
                {t.fromBucket ? BUCKET[t.fromBucket] : 'Ngoài ví'} →{' '}
                {t.toBucket ? BUCKET[t.toBucket] : 'Ra khỏi ví'}
                {t.type === 'ADJUSTMENT' && t.note ? ` · ${t.note}` : ''}
              </T>
              {t.shopOrderCode && scope.orderHref && t.shopOrderId ? (
                <Pressable onPress={() => router.push(scope.orderHref!(t.shopOrderId!))}>
                  <T variant="caption" color={colors.primary}>
                    {t.shopOrderCode}
                  </T>
                </Pressable>
              ) : t.shopOrderCode ? (
                <T variant="caption">{t.shopOrderCode}</T>
              ) : null}
              <T variant="caption">{formatDateTime(t.createdAt)}</T>
            </View>
            <T bold color={out ? colors.danger : into ? colors.success : colors.text}>
              {out ? '-' : into ? '+' : ''}
              {formatMoney(t.amount)}
            </T>
          </Card>
        );
      }}
    />
  );
}

/** Lịch sử yêu cầu rút: trạng thái, tài khoản nhận, mã giao dịch; hủy được khi sàn chưa duyệt */
export function WithdrawalsList({
  scope,
  header,
  onRefreshWallet,
}: {
  scope: WalletScope;
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState<Withdrawal | null>(null);
  const list = usePagedList<Withdrawal>(
    [...scope.queryKey, 'withdrawals'],
    `${scope.base}/withdrawals`,
  );
  const cancel = useMutation({
    mutationFn: (w: Withdrawal) =>
      api<Withdrawal>(`${scope.base}/withdrawals/${w.id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scope.queryKey });
      notify('Đã hủy yêu cầu rút, tiền trở lại ngăn khả dụng.');
    },
    onError: (e) => {
      notify(errorMessage(e));
      void queryClient.invalidateQueries({ queryKey: scope.queryKey });
    },
  });
  return (
    <>
      <FlatList
        data={list.items}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }}
        onEndReached={list.loadMore}
        refreshing={list.isRefetching && !list.isFetchingNextPage}
        onRefresh={() => {
          void list.refetch();
          onRefreshWallet();
        }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          list.isPending ? (
            <Loading full={false} />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <EmptyState
              icon="business-outline"
              title="Chưa có yêu cầu rút tiền"
              description="Bấm Rút tiền ở ô Khả dụng. Mỗi lúc một yêu cầu, sàn duyệt rồi chuyển khoản."
            />
          )
        }
        renderItem={({ item: w }) => {
          const st = WITHDRAWAL_STATUS[w.status];
          return (
            <Card style={{ gap: 4 }}>
              <Row between wrap gap={6}>
                <T bold color={colors.primary}>
                  {formatMoney(w.amount)}
                </T>
                <Badge label={st.label} tone={st.tone} />
              </Row>
              <T variant="caption">
                {w.bankAccount.bankName} · {w.bankAccount.accountNumber} ·{' '}
                {w.bankAccount.accountName} · gửi {formatDateTime(w.createdAt)}
              </T>
              {w.reason ? (
                <T variant="caption" color={colors.danger}>
                  Lý do: {w.reason}
                </T>
              ) : null}
              {w.status === 'PAID' ? (
                <T variant="caption" color={colors.success}>
                  Đã chuyển lúc {formatDateTime(w.paidAt)} · mã giao dịch {w.transferCode}
                </T>
              ) : null}
              {w.canCancel ? (
                <Button
                  small
                  variant="outline"
                  title="Hủy yêu cầu"
                  onPress={() => setCancelling(w)}
                />
              ) : null}
            </Card>
          );
        }}
      />
      <ConfirmSheet
        visible={cancelling !== null}
        onClose={() => setCancelling(null)}
        title="Hủy yêu cầu rút tiền?"
        description={`${formatMoney(cancelling?.amount ?? 0)} được mở khóa, trở lại ngăn khả dụng.`}
        confirmLabel="Hủy yêu cầu"
        danger
        onConfirm={() => cancel.mutateAsync(cancelling!)}
      />
    </>
  );
}

/** Rút tiền (FIN-04, AFF-05): số tiền từ mức tối thiểu tới toàn bộ số khả dụng, về tài khoản của `payee` */
export function WithdrawSheet({
  scope,
  payee,
  visible,
  onClose,
  wallet,
  onDone,
}: {
  scope: WalletScope;
  payee: Payee;
  visible: boolean;
  onClose: () => void;
  wallet: Wallet;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState<number | null>(wallet.available);
  // Mỗi lần mở hộp một mã chống gửi lặp
  const [key, setKey] = useState(() => Crypto.randomUUID());
  const [last, setLast] = useState(false);
  if (visible !== last) {
    setLast(visible);
    if (visible) {
      setAmount(wallet.available);
      setKey(Crypto.randomUUID());
    }
  }
  const bank = payee.account;
  const tooSmall = (amount ?? 0) < wallet.withdrawMin;
  const tooBig = (amount ?? 0) > wallet.available;
  const submit = useMutation({
    mutationFn: () =>
      api<Withdrawal>(`${scope.base}/withdrawals`, {
        method: 'POST',
        idempotencyKey: key,
        body: { amount },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scope.queryKey });
      notify('Đã gửi yêu cầu rút tiền, chờ sàn duyệt.');
      onDone();
    },
    onError: (e) => {
      notify(errorMessage(e));
      void queryClient.invalidateQueries({ queryKey: scope.queryKey });
    },
  });
  return (
    <ConfirmSheet
      visible={visible}
      onClose={onClose}
      title="Rút tiền về tài khoản ngân hàng"
      description="Số tiền được khóa ngay, sàn duyệt rồi chuyển khoản kèm biên lai. Không thu phí rút."
      confirmLabel="Gửi yêu cầu rút"
      disabled={tooSmall || tooBig || !bank}
      onConfirm={() => submit.mutateAsync()}
    >
      <Row between>
        <T muted>Số tiền rút</T>
        <Pressable onPress={() => setAmount(wallet.available)}>
          <T color={colors.primary}>Rút hết {formatMoney(wallet.available)}</T>
        </Pressable>
      </Row>
      <NumberField
        value={amount}
        onChange={setAmount}
        suffix="đ"
        error={
          tooBig
            ? `Vượt số dư khả dụng ${formatMoney(wallet.available)}.`
            : tooSmall
              ? `Rút tối thiểu ${formatMoney(wallet.withdrawMin)}.`
              : undefined
        }
        hint={`Tối thiểu ${formatMoney(wallet.withdrawMin)}, tối đa ${formatMoney(wallet.available)}.`}
      />
      <View style={{ backgroundColor: colors.bg, padding: 10, borderRadius: radius.md, gap: 2 }}>
        <T bold>Tài khoản nhận ({payee.source})</T>
        <T variant="caption">
          {bank
            ? `${bank.bankName} · ${maskAccount(bank.accountNumber)} · ${bank.accountName}`
            : payee.loading
              ? 'Đang tải...'
              : 'Chưa có tài khoản ngân hàng.'}
        </T>
        <Pressable
          onPress={() => {
            onClose();
            router.push(payee.changeHref);
          }}
        >
          <T variant="caption" color={colors.primary}>
            {payee.changeLabel} ›
          </T>
        </Pressable>
      </View>
    </ConfirmSheet>
  );
}
