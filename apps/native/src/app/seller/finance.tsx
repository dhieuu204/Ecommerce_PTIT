import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  Row,
  T,
  Tabs,
  type IconName,
} from '@/components/ui';
import { BUCKET, EARNING_STATUS, TX_TYPE, WITHDRAWAL_STATUS } from '@/features/seller/labels';
import { ConfirmSheet, NumberField } from '@/features/seller/ui';
import { SELLER_WALLET_KEY } from '@/features/seller/queries';
import { useMyShop } from '@/hooks/use-my-shop';
import type { Withdrawal } from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import type { Earning, EarningStatus, Wallet, WalletTransaction } from '@/lib/finance-types';
import { formatDateTime, formatMoney, maskAccount } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { errorMessage } from '@/lib/query';
import { colors, radius } from '@/theme';

const EARNING_FILTERS: Array<{ value: EarningStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'HELD', label: 'Đang giữ' },
  { value: 'AVAILABLE', label: 'Khả dụng' },
  { value: 'UNPAID', label: 'Chưa có tiền' },
  { value: 'FAILED', label: 'Giao thất bại' },
  { value: 'REFUNDED', label: 'Trả hàng' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

type Tab = 'EARNINGS' | 'HISTORY' | 'WITHDRAWALS';

/**
 * Kênh người bán › Tài chính (FIN-01, FIN-02, FIN-04): số dư ví 3 ngăn, tiền từng đơn kèm lý do chưa khả dụng,
 * lịch sử biến động, rút tiền (khóa tiền, chờ sàn duyệt và chuyển khoản).
 */
export default function SellerFinanceScreen() {
  const [tab, setTab] = useState<Tab>('EARNINGS');
  const [withdrawing, setWithdrawing] = useState(false);
  const wallet = useQuery({
    queryKey: [...SELLER_WALLET_KEY, 'balance'],
    queryFn: () => api<Wallet>(`${API.payment}/shops/me/wallet`),
  });

  const header = (
    <View style={{ gap: 12, marginBottom: 4 }}>
      {wallet.isPending ? (
        <Loading full={false} />
      ) : wallet.isError ? (
        <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} />
      ) : (
        <Balances
          wallet={wallet.data}
          onWithdraw={() => setWithdrawing(true)}
          onOpenWithdrawals={() => setTab('WITHDRAWALS')}
        />
      )}
      <FlowSteps />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Tài chính' }} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'EARNINGS', label: 'Tiền theo đơn' },
          { value: 'HISTORY', label: 'Lịch sử ví' },
          { value: 'WITHDRAWALS', label: 'Rút tiền' },
        ]}
      />
      {tab === 'EARNINGS' ? (
        <EarningsList header={header} onRefreshWallet={() => void wallet.refetch()} />
      ) : tab === 'HISTORY' ? (
        <HistoryList header={header} onRefreshWallet={() => void wallet.refetch()} />
      ) : (
        <WithdrawalsList header={header} onRefreshWallet={() => void wallet.refetch()} />
      )}
      {wallet.data ? (
        <WithdrawSheet
          visible={withdrawing}
          onClose={() => setWithdrawing(false)}
          wallet={wallet.data}
          onDone={() => setTab('WITHDRAWALS')}
        />
      ) : null}
    </View>
  );
}

function Balances({
  wallet: w,
  onWithdraw,
  onOpenWithdrawals,
}: {
  wallet: Wallet;
  onWithdraw: () => void;
  onOpenWithdrawals: () => void;
}) {
  const canWithdraw = !w.openWithdrawal && w.available >= w.withdrawMin;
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
                Rút tối thiểu {formatMoney(w.withdrawMin)} mỗi lần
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

/** Bốn chặng của tiền: dễ hiểu cho seller mới */
function FlowSteps() {
  const steps: Array<{ icon: IconName; title: string; text: string }> = [
    {
      icon: 'cash-outline',
      title: 'Có tiền',
      text: 'Trả trước: người mua đã thanh toán. COD: GHN đã giao hàng.',
    },
    {
      icon: 'hourglass-outline',
      title: 'Đang giữ',
      text: 'Chờ đơn hoàn tất: người mua bấm Đã nhận hàng, hoặc hết hạn thì tự hoàn tất.',
    },
    {
      icon: 'cash',
      title: 'Khả dụng',
      text: 'Đơn hoàn tất, không còn yêu cầu trả hàng, tiền đã về sàn (COD: sau đối soát GHN).',
    },
    {
      icon: 'business-outline',
      title: 'Rút tiền',
      text: 'Gửi yêu cầu (tiền bị khóa), sàn duyệt rồi chuyển khoản kèm biên lai.',
    },
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {steps.map((s, i) => (
        <Card key={s.title} style={{ width: 200, gap: 4 }}>
          <Row gap={6}>
            <Ionicons name={s.icon} size={18} color={colors.primary} />
            <T bold>
              {i + 1}. {s.title}
            </T>
          </Row>
          <T variant="caption">{s.text}</T>
        </Card>
      ))}
    </ScrollView>
  );
}

function EarningsList({
  header,
  onRefreshWallet,
}: {
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const [status, setStatus] = useState<EarningStatus | 'ALL'>('ALL');
  const list = usePagedList<Earning>(
    [...SELLER_WALLET_KEY, 'earnings'],
    `${API.payment}/shops/me/earnings`,
    {
      status: status === 'ALL' ? undefined : status,
    },
  );
  return (
    <FlatList
      data={list.items}
      keyExtractor={(e) => e.shopOrderId}
      contentContainerStyle={{ padding: 12, gap: 10, flexGrow: 1 }}
      onEndReached={list.loadMore}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => {
        void list.refetch();
        onRefreshWallet();
      }}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          {header}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {EARNING_FILTERS.map((f) => (
              <Chip
                key={f.value}
                label={f.label}
                active={status === f.value}
                onPress={() => setStatus(f.value)}
              />
            ))}
          </ScrollView>
        </View>
      }
      ListEmptyComponent={
        list.isPending ? (
          <Loading full={false} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <EmptyState
            icon="receipt-outline"
            title="Chưa có khoản tiền nào"
            description="Tiền của mỗi đơn hiện ở đây khi người mua đặt hàng."
          />
        )
      }
      renderItem={({ item: e }) => {
        const s = EARNING_STATUS[e.status];
        return (
          <Card onPress={() => router.push(`/seller/orders/${e.shopOrderId}`)} style={{ gap: 4 }}>
            <Row between>
              <T bold color={colors.primary}>
                {e.shopOrderCode}
              </T>
              <Badge label={s.label} tone={s.tone} />
            </Row>
            <T variant="caption">
              {e.paymentMethod === 'COD' ? 'COD' : 'VNPay'} · {formatDateTime(e.createdAt)}
            </T>
            <Row between>
              <T variant="caption">Tiền hàng</T>
              <T>{formatMoney(e.subtotal - e.shopDiscount)}</T>
            </Row>
            <Row between>
              <T variant="caption">Phí sàn ({e.platformFeeRate / 100}%)</T>
              <T>-{formatMoney(e.platformFee)}</T>
            </Row>
            <Row between>
              <T variant="caption">Shop nhận</T>
              <T bold color={colors.primary}>
                {formatMoney(e.sellerReceives)}
              </T>
            </Row>
            {e.returnDeduction > 0 ? (
              <T variant="caption" color={colors.warning}>
                Đã trừ trả hàng {formatMoney(e.returnDeduction)}
              </T>
            ) : null}
            {e.waitingFor ? <T variant="caption">{e.waitingFor}</T> : null}
            {e.releasedAt ? (
              <T variant="caption">Khả dụng lúc {formatDateTime(e.releasedAt)}</T>
            ) : null}
          </Card>
        );
      }}
    />
  );
}

function HistoryList({
  header,
  onRefreshWallet,
}: {
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const list = usePagedList<WalletTransaction>(
    [...SELLER_WALLET_KEY, 'transactions'],
    `${API.payment}/shops/me/wallet/transactions`,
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
              {t.shopOrderCode ? (
                <Pressable onPress={() => router.push(`/seller/orders/${t.shopOrderId}`)}>
                  <T variant="caption" color={colors.primary}>
                    {t.shopOrderCode}
                  </T>
                </Pressable>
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
function WithdrawalsList({
  header,
  onRefreshWallet,
}: {
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState<Withdrawal | null>(null);
  const list = usePagedList<Withdrawal>(
    [...SELLER_WALLET_KEY, 'withdrawals'],
    `${API.payment}/shops/me/withdrawals`,
  );
  const cancel = useMutation({
    mutationFn: (w: Withdrawal) =>
      api<Withdrawal>(`${API.payment}/shops/me/withdrawals/${w.id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SELLER_WALLET_KEY });
      notify('Đã hủy yêu cầu rút, tiền trở lại ngăn khả dụng.');
    },
    onError: (e) => {
      notify(errorMessage(e));
      void queryClient.invalidateQueries({ queryKey: SELLER_WALLET_KEY });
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

/** Rút tiền (FIN-04): số tiền từ mức tối thiểu tới toàn bộ số khả dụng, về tài khoản trong hồ sơ shop */
function WithdrawSheet({
  visible,
  onClose,
  wallet,
  onDone,
}: {
  visible: boolean;
  onClose: () => void;
  wallet: Wallet;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const shop = useMyShop();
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
  const bank = shop.data?.shop?.bankAccount;
  const tooSmall = (amount ?? 0) < wallet.withdrawMin;
  const tooBig = (amount ?? 0) > wallet.available;
  const submit = useMutation({
    mutationFn: () =>
      api<Withdrawal>(`${API.payment}/shops/me/withdrawals`, {
        method: 'POST',
        idempotencyKey: key,
        body: { amount },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SELLER_WALLET_KEY });
      notify('Đã gửi yêu cầu rút tiền, chờ sàn duyệt.');
      onDone();
    },
    onError: (e) => {
      notify(errorMessage(e));
      void queryClient.invalidateQueries({ queryKey: SELLER_WALLET_KEY });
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
        <T bold>Tài khoản nhận (theo hồ sơ shop)</T>
        <T variant="caption">
          {bank
            ? `${bank.bankName} · ${maskAccount(bank.accountNumber)} · ${bank.accountName}`
            : shop.isPending
              ? 'Đang tải...'
              : 'Shop chưa có tài khoản ngân hàng.'}
        </T>
        <Pressable
          onPress={() => {
            onClose();
            router.push('/seller/shop-profile');
          }}
        >
          <T variant="caption" color={colors.primary}>
            Đổi tài khoản ở Hồ sơ shop (cần sàn duyệt lại) ›
          </T>
        </Pressable>
      </View>
    </ConfirmSheet>
  );
}
