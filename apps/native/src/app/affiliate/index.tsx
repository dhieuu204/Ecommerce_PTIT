/**
 * Khu Cộng tác viên › Hiệu quả tiếp thị (P7, AFF-06), như apps/web/src/pages/affiliate/overview.tsx và menu của
 * AffiliateLayout: mã CTV, số dư, lối vào các mục, lượt bấm, đơn, hoa hồng theo ngày, sản phẩm mang về nhiều hoa
 * hồng nhất. Tài khoản bị khóa thì hiện dải báo.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import {
  EmptyState,
  ErrorState,
  IconButton,
  Ionicons,
  Loading,
  Row,
  Screen,
  Section,
  StatTile,
  T,
  type IconName,
} from '@/components/ui';
import { copyText } from '@/features/affiliate/link-button';
import { AFFILIATE_WALLET_KEY, useMyAffiliate } from '@/features/affiliate/hooks';
import { openProduct } from '@/features/shopping/catalog';
import { DailyBars } from '@/features/reports/daily-bars';
import { ReportRangePicker, useReportRange } from '@/features/reports/range';
import type { AffiliateStats } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import type { Wallet } from '@/lib/finance-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { cardStyle, colors, radius, space } from '@/theme';

/** Các mục của khu Cộng tác viên (menu của web) */
const MENU: Array<{ icon: IconName; title: string; href: Href }> = [
  { icon: 'pricetags-outline', title: 'Sản phẩm có hoa hồng', href: '/affiliate/products' },
  { icon: 'receipt-outline', title: 'Đơn qua link của tôi', href: '/affiliate/orders' },
  { icon: 'wallet-outline', title: 'Ví và rút tiền', href: '/affiliate/wallet' },
  { icon: 'person-outline', title: 'Hồ sơ cộng tác viên', href: '/affiliate/profile' },
];

export default function AffiliateOverviewScreen() {
  const me = useMyAffiliate();
  const r = useReportRange();
  const stats = useQuery({
    queryKey: ['affiliate', 'stats', r.range],
    queryFn: () => api<AffiliateStats>(`${API.market}/affiliates/me/stats`, { query: r.range }),
    enabled: !r.error,
    placeholderData: keepPreviousData,
  });
  const wallet = useQuery({
    queryKey: [...AFFILIATE_WALLET_KEY, 'balance'],
    queryFn: () => api<Wallet>(`${API.payment}/affiliates/me/wallet`),
  });
  const a = me.data?.affiliate;
  const code = a?.code;

  return (
    <Screen
      padded
      edges={[]}
      refreshing={stats.isRefetching || wallet.isRefetching}
      onRefresh={() => {
        void me.refetch();
        void stats.refetch();
        void wallet.refetch();
      }}
    >
      <View style={{ gap: space.md }}>
        {me.data?.status === 'SUSPENDED' ? (
          <SuspendedNotice reason={a?.suspendReason ?? null} />
        ) : null}

        <View style={[cardStyle, { gap: 4 }]}>
          <T variant="caption">Mã cộng tác viên</T>
          <Row gap={space.sm}>
            <T variant="title" style={{ letterSpacing: 4 }}>
              {code ?? '—'}
            </T>
            {code ? (
              <IconButton
                name="copy-outline"
                accessibilityLabel="Sao chép mã"
                onPress={() => void copyText(code, 'Đã sao chép mã.')}
              />
            ) : null}
          </Row>
          <T variant="caption">Mã nằm sẵn trong mọi link bạn lấy ở mục Sản phẩm có hoa hồng.</T>
        </View>

        <Pressable
          onPress={() => router.push('/affiliate/wallet')}
          style={{ backgroundColor: colors.primary, borderRadius: radius.lg, padding: 16, gap: 6 }}
        >
          <Row gap={6}>
            <Ionicons name="wallet-outline" size={18} color={colors.onPrimary} />
            <T color={colors.onPrimary}>Hoa hồng khả dụng</T>
          </Row>
          <T variant="title" color={colors.onPrimary} style={{ fontSize: 28 }}>
            {wallet.data ? formatMoney(wallet.data.available) : '—'}
          </T>
          <Row between>
            <T color={colors.onPrimary}>
              Đang giữ {wallet.data ? formatMoney(wallet.data.pending) : '—'}
            </T>
            <T bold color={colors.onPrimary}>
              Ví và rút tiền ›
            </T>
          </Row>
        </Pressable>

        <View style={[cardStyle, { padding: 0 }]}>
          {MENU.map((m, i) => (
            <Pressable
              key={m.title}
              onPress={() => router.push(m.href)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                padding: space.md,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
              }}
            >
              <Ionicons name={m.icon} size={20} color={colors.primary} />
              <T style={{ flex: 1 }}>{m.title}</T>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </View>

        <Section>
          <ReportRangePicker r={r} />
        </Section>

        {r.error ? null : stats.isPending ? (
          <Loading full={false} />
        ) : stats.isError ? (
          <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
        ) : (
          <StatsView data={stats.data} />
        )}
      </View>
    </Screen>
  );
}

function StatsView({ data }: { data: AffiliateStats }) {
  const rate =
    data.clicks > 0
      ? `Tỉ lệ ra đơn ${((data.orders / data.clicks) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
      : undefined;
  return (
    <View style={{ gap: space.md }}>
      <StatTile
        label="Hoa hồng dự kiến"
        value={formatMoney(data.commission)}
        hint="Của đơn chưa hủy, chưa trừ phần trả hàng"
      />
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <StatTile label="Lượt bấm link" value={formatNumber(data.clicks)} />
        </View>
        <View style={{ flex: 1 }}>
          <StatTile label="Đơn qua link" value={formatNumber(data.orders)} hint={rate} />
        </View>
      </Row>
      <Section title="Hoa hồng theo ngày">
        <T variant="caption">Tính theo ngày đặt đơn, giờ Việt Nam.</T>
        <DailyBars
          points={data.daily.map((d) => ({ date: d.date, value: d.commission }))}
          emptyText="Chưa có đơn nào trong khoảng ngày này."
        />
      </Section>
      <Section title="Sản phẩm mang về nhiều hoa hồng nhất">
        {data.topProducts.length === 0 ? (
          <EmptyState
            icon="cube-outline"
            title="Chưa có sản phẩm nào"
            description="Sản phẩm bán được qua link của bạn sẽ hiện ở đây."
          />
        ) : (
          data.topProducts.map((p, i) => (
            <Pressable
              key={p.productId}
              onPress={() => openProduct(p.productId)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                paddingVertical: 6,
              }}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: radius.round,
                  backgroundColor: colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <T bold color={colors.primary} style={{ fontSize: 12 }}>
                  {i + 1}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T numberOfLines={2}>{p.name}</T>
                <T variant="caption">{p.quantity} sản phẩm</T>
              </View>
              <T bold color={colors.primary}>
                {formatMoney(p.commission)}
              </T>
            </Pressable>
          ))
        )}
      </Section>
    </View>
  );
}

/** Dải báo CTV bị khóa: link không tính đơn mới, không rút được tiền; đơn cũ vẫn tính hoa hồng */
export function SuspendedNotice({ reason }: { reason: string | null }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: space.sm,
        backgroundColor: colors.warningSoft,
        borderRadius: radius.md,
        padding: space.md,
      }}
    >
      <Ionicons name="shield-outline" size={22} color={colors.warning} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold>Tài khoản cộng tác viên đang bị khóa.</T>
        {reason ? <T>Lý do: {reason}</T> : null}
        <T variant="caption">
          Link của bạn tạm không tính đơn mới và chưa rút được tiền. Đơn đặt trước đó vẫn được tính
          hoa hồng như thường.
        </T>
      </View>
    </View>
  );
}
