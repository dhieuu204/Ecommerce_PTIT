import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import {
  Badge,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  Row,
  T,
  Tabs,
  type IconName,
} from '@/components/ui';
import {
  Balances,
  HistoryList,
  WithdrawalsList,
  WithdrawSheet,
  type Payee,
  type WalletScope,
} from '@/features/finance/wallet-parts';
import { EARNING_STATUS } from '@/features/seller/labels';
import { SELLER_WALLET_KEY } from '@/features/seller/queries';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api } from '@/lib/api';
import type { Earning, EarningStatus, Wallet } from '@/lib/finance-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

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

const SHOP_WALLET: WalletScope = {
  base: `${API.payment}/shops/me`,
  queryKey: SELLER_WALLET_KEY,
  orderHref: (id) => `/seller/orders/${id}`,
};

/**
 * Kênh người bán › Tài chính (FIN-01, FIN-02, FIN-04): số dư ví 3 ngăn, tiền từng đơn kèm lý do chưa khả dụng,
 * lịch sử biến động, rút tiền (khóa tiền, chờ sàn duyệt và chuyển khoản).
 */
export default function SellerFinanceScreen() {
  const [tab, setTab] = useState<Tab>('EARNINGS');
  const [withdrawing, setWithdrawing] = useState(false);
  const shop = useMyShop();
  const payee: Payee = {
    account: shop.data?.shop?.bankAccount,
    loading: shop.isPending,
    source: 'theo hồ sơ shop',
    changeLabel: 'Đổi tài khoản ở Hồ sơ shop (cần sàn duyệt lại)',
    changeHref: '/seller/shop-profile',
  };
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
        <HistoryList
          scope={SHOP_WALLET}
          header={header}
          onRefreshWallet={() => void wallet.refetch()}
        />
      ) : (
        <WithdrawalsList
          scope={SHOP_WALLET}
          header={header}
          onRefreshWallet={() => void wallet.refetch()}
        />
      )}
      {wallet.data ? (
        <WithdrawSheet
          scope={SHOP_WALLET}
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
