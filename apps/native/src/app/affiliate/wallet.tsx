/**
 * Khu Cộng tác viên › Ví và rút tiền (P7, AFF-05), như apps/web/src/pages/affiliate/wallet.tsx: cùng ví 3 ngăn
 * của shop (features/finance/wallet-parts.tsx). Hoa hồng đi cùng nhịp tiền của shop: đang giữ khi đơn có tiền,
 * khả dụng khi đơn hoàn tất. Tài khoản bị khóa thì chưa rút được.
 */
import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, View } from 'react-native';
import { Badge, Card, EmptyState, ErrorState, Loading, Row, T, Tabs } from '@/components/ui';
import { AFFILIATE_WALLET_KEY, useMyAffiliate } from '@/features/affiliate/hooks';
import {
  Balances,
  HistoryList,
  WithdrawalsList,
  WithdrawSheet,
  type Payee,
  type WalletScope,
} from '@/features/finance/wallet-parts';
import { EARNING_STATUS } from '@/features/seller/labels';
import type { Commission } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import type { Wallet } from '@/lib/finance-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

const SCOPE: WalletScope = {
  base: `${API.payment}/affiliates/me`,
  queryKey: AFFILIATE_WALLET_KEY,
  // CTV không mở được đơn của người mua
  orderHref: null,
};

type Tab = 'COMMISSIONS' | 'HISTORY' | 'WITHDRAWALS';

export default function AffiliateWalletScreen() {
  const [tab, setTab] = useState<Tab>('COMMISSIONS');
  const [withdrawing, setWithdrawing] = useState(false);
  const me = useMyAffiliate();
  const suspended = me.data?.status === 'SUSPENDED';
  const wallet = useQuery({
    queryKey: [...AFFILIATE_WALLET_KEY, 'balance'],
    queryFn: () => api<Wallet>(`${API.payment}/affiliates/me/wallet`),
  });
  const payee: Payee = {
    account: me.data?.affiliate?.bankAccount,
    loading: me.isPending,
    source: 'theo hồ sơ cộng tác viên',
    changeLabel: 'Đổi tài khoản ở Hồ sơ cộng tác viên (không cần duyệt lại)',
    changeHref: '/affiliate/profile',
  };

  const header = (
    <View style={{ marginBottom: 4 }}>
      {wallet.isPending ? (
        <Loading full={false} />
      ) : wallet.isError ? (
        <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} />
      ) : (
        <Balances
          wallet={wallet.data}
          blockedReason={suspended ? 'Tài khoản đang bị khóa nên chưa rút được' : undefined}
          onWithdraw={() => setWithdrawing(true)}
          onOpenWithdrawals={() => setTab('WITHDRAWALS')}
        />
      )}
    </View>
  );
  const refreshWallet = () => void wallet.refetch();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Ví và rút tiền' }} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'COMMISSIONS', label: 'Hoa hồng theo đơn' },
          { value: 'HISTORY', label: 'Lịch sử ví' },
          { value: 'WITHDRAWALS', label: 'Rút tiền' },
        ]}
      />
      {tab === 'COMMISSIONS' ? (
        <CommissionsList header={header} onRefreshWallet={refreshWallet} />
      ) : tab === 'HISTORY' ? (
        <HistoryList scope={SCOPE} header={header} onRefreshWallet={refreshWallet} />
      ) : (
        <WithdrawalsList scope={SCOPE} header={header} onRefreshWallet={refreshWallet} />
      )}
      {wallet.data && !suspended ? (
        <WithdrawSheet
          scope={SCOPE}
          payee={payee}
          visible={withdrawing}
          onClose={() => setWithdrawing(false)}
          wallet={wallet.data}
          onDone={() => setTab('WITHDRAWALS')}
        />
      ) : null}
    </View>
  );
}

function CommissionsList({
  header,
  onRefreshWallet,
}: {
  header: ReactElement;
  onRefreshWallet: () => void;
}) {
  const list = usePagedList<Commission>(
    [...AFFILIATE_WALLET_KEY, 'commissions'],
    `${API.payment}/affiliates/me/commissions`,
  );
  return (
    <FlatList
      data={list.items}
      keyExtractor={(c) => c.shopOrderId}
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
            icon="receipt-outline"
            title="Chưa có hoa hồng nào"
            description="Hoa hồng của mỗi đơn qua link hiện ở đây khi người mua thanh toán hoặc nhận hàng COD."
          />
        )
      }
      renderItem={({ item: c }) => {
        const s = EARNING_STATUS[c.status];
        return (
          <Card style={{ gap: 4 }}>
            <Row between wrap gap={6}>
              <T bold>{c.shopOrderCode}</T>
              <Badge label={s.label} tone={s.tone} />
            </Row>
            <T variant="caption">{formatDateTime(c.createdAt)}</T>
            <Row between>
              <T variant="caption">Hoa hồng lúc đặt</T>
              <T>{formatMoney(c.commission)}</T>
            </Row>
            <Row between>
              <T variant="caption">Bạn nhận</T>
              <T bold color={colors.primary}>
                {formatMoney(c.receives)}
              </T>
            </Row>
            {c.returnCommissionReversed > 0 ? (
              <T variant="caption" color={colors.warning}>
                Đã trừ trả hàng {formatMoney(c.returnCommissionReversed)}
              </T>
            ) : null}
            {c.waitingFor ? <T variant="caption">{c.waitingFor}</T> : null}
          </Card>
        );
      }}
    />
  );
}
