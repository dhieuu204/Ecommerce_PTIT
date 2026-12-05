import { DailyBars } from '@/features/reports/daily-bars';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  Divider,
  EmptyState,
  ErrorState,
  Loading,
  Row,
  Screen,
  Section,
  StatTile,
  T,
  Tabs,
} from '@/components/ui';
import { ProductThumb } from '@/features/seller/ui';
import { ReportRangePicker, useReportRange } from '@/features/reports/range';
import { API, api } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import type { SellerFinanceReport, ShopOperationsReport } from '@/lib/report-types';
import { colors, radius, whiteAlpha } from '@/theme';

/** Phần nghìn → phần trăm: 125 → "12,5%" */
const formatPerMille = (v: number) => `${(v / 10).toFixed(1).replace('.', ',').replace(',0', '')}%`;
type Tab = 'OPS' | 'FIN';

/** Kênh người bán › Báo cáo (RPT-01 vận hành, RPT-02 tài chính) của shop mình */
export default function SellerReportsScreen() {
  const [tab, setTab] = useState<Tab>('OPS');
  const r = useReportRange();
  const { range, error: rangeError } = r;

  const operations = useQuery({
    queryKey: ['seller', 'reports', 'operations', range],
    queryFn: () =>
      api<ShopOperationsReport>(`${API.market}/shops/me/reports/operations`, { query: range }),
    enabled: tab === 'OPS' && !rangeError,
    placeholderData: keepPreviousData,
  });
  const finance = useQuery({
    queryKey: ['seller', 'reports', 'finance', range],
    queryFn: () =>
      api<SellerFinanceReport>(`${API.payment}/shops/me/reports/finance`, { query: range }),
    enabled: tab === 'FIN' && !rangeError,
    placeholderData: keepPreviousData,
  });
  const q = tab === 'OPS' ? operations : finance;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Báo cáo' }} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'OPS', label: 'Vận hành' },
          { value: 'FIN', label: 'Tài chính' },
        ]}
      />
      <Screen padded onRefresh={() => void q.refetch()} refreshing={q.isRefetching} edges={[]}>
        <View style={{ gap: 12 }}>
          <T variant="caption">Số liệu bán hàng và tiền của shop theo khoảng ngày, giờ Việt Nam.</T>
          <Section>
            <ReportRangePicker r={r} />
          </Section>

          {rangeError ? null : q.isPending ? (
            <Loading full={false} />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : tab === 'OPS' && operations.data ? (
            <OperationsView data={operations.data} />
          ) : tab === 'FIN' && finance.data ? (
            <FinanceView data={finance.data} />
          ) : null}
        </View>
      </Screen>
    </View>
  );
}

function OperationsView({ data }: { data: ShopOperationsReport }) {
  const s = data.summary;
  return (
    <View style={{ gap: 12 }}>
      <Row gap={8} wrap>
        <StatTile
          label="Giá trị đặt hàng"
          value={formatMoney(s.orderValue)}
          tone="primary"
          hint={
            s.orderCount > 0
              ? `Trung bình ${formatMoney(Math.round(s.orderValue / s.orderCount))}/đơn`
              : 'Chưa có đơn'
          }
        />
        <StatTile label="Số đơn" value={formatNumber(s.orderCount)} hint="Đơn đã đặt" />
        <StatTile
          label="Đơn hoàn tất"
          value={formatNumber(s.completedCount)}
          hint={`Đã giao ${formatNumber(s.deliveredCount)} đơn`}
        />
        <StatTile
          label="Doanh số"
          value={formatMoney(s.revenue)}
          hint="Của đơn hoàn tất, sau giảm giá và trả hàng"
        />
        <StatTile
          label="Tỉ lệ hủy"
          value={formatPerMille(s.cancelRate)}
          hint={`${formatNumber(s.cancelledCount)} / ${formatNumber(s.orderCount)} đơn bị hủy`}
        />
        <StatTile
          label="Tỉ lệ trả hàng"
          value={formatPerMille(s.returnRate)}
          hint={`${formatNumber(s.returnedCount)} / ${formatNumber(s.deliveredCount)} đơn đã giao được hoàn tiền trả hàng`}
        />
      </Row>

      <Section title="Đơn hàng theo ngày">
        <T variant="caption">Cột: giá trị đặt hàng</T>
        <DailyBars points={data.daily.map((d) => ({ date: d.date, value: d.orderValue }))} />
      </Section>

      <Section title="Sản phẩm bán chạy">
        <T variant="caption">10 sản phẩm bán nhiều nhất (đơn không bị hủy)</T>
        {data.topProducts.length === 0 ? (
          <EmptyState icon="cube-outline" title="Chưa có sản phẩm bán ra" />
        ) : (
          data.topProducts.map((p, i) => (
            <View key={p.productId}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => router.push(`/seller/products/${p.productId}`)}>
                <Row gap={10} style={{ paddingVertical: 6 }}>
                  <T bold color={colors.muted} style={{ width: 20 }}>
                    {i + 1}
                  </T>
                  <ProductThumb url={p.image} size={40} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={2}>{p.name}</T>
                    <T variant="caption">
                      Đã bán{' '}
                      <T variant="caption" bold color={colors.text}>
                        {formatNumber(p.quantity)}
                      </T>{' '}
                      · Tiền hàng {formatMoney(p.amount)}
                    </T>
                  </View>
                </Row>
              </Pressable>
            </View>
          ))
        )}
      </Section>

      <Section title="Hiệu quả voucher">
        <T variant="caption">Voucher của shop</T>
        {data.vouchers.length === 0 ? (
          <EmptyState icon="pricetags-outline" title="Chưa có đơn dùng voucher" />
        ) : (
          data.vouchers.map((v, i) => (
            <View key={v.voucherId} style={{ gap: 2 }}>
              {i > 0 ? <Divider /> : null}
              <T bold>
                {v.code} <T variant="caption">{v.name}</T>
              </T>
              <T variant="caption">
                Số đơn {formatNumber(v.orderCount)} · Tổng giảm {formatMoney(v.discountTotal)} · Giá
                trị đơn {formatMoney(v.orderValue)}
              </T>
            </View>
          ))
        )}
      </Section>
    </View>
  );
}

function FinanceView({ data }: { data: SellerFinanceReport }) {
  const s = data.summary;
  if (!data.hasWallet) {
    return (
      <Section title="Tài chính của shop">
        <EmptyState
          icon="wallet-outline"
          title="Chưa có số liệu tài chính"
          description="Số liệu hiện khi shop có đơn đầu tiên được người mua thanh toán hoặc giao thành công (COD)."
        />
      </Section>
    );
  }
  const b = data.balance;
  const parts = [
    { label: 'Khả dụng', value: b.available, color: colors.success },
    { label: 'Đang giữ', value: b.pending, color: colors.warning },
    { label: 'Đang khóa', value: b.locked, color: colors.faint },
  ];
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{ backgroundColor: colors.primary, borderRadius: radius.lg, padding: 16, gap: 8 }}
      >
        <T color={colors.onPrimary}>Số dư ví hiện tại</T>
        <T variant="title" color={colors.onPrimary} style={{ fontSize: 26 }}>
          {formatMoney(b.total)}
        </T>
        {b.total > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              height: 8,
              borderRadius: radius.round,
              overflow: 'hidden',
              backgroundColor: whiteAlpha(0.3),
            }}
          >
            {parts.map((p) =>
              p.value > 0 ? (
                <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />
              ) : null,
            )}
          </View>
        ) : null}
        {parts.map((p) => (
          <Row key={p.label} between>
            <T color={colors.onPrimary}>{p.label}</T>
            <T color={colors.onPrimary} bold>
              {formatMoney(p.value)}
            </T>
          </Row>
        ))}
        <Pressable onPress={() => router.push('/seller/finance')}>
          <T variant="caption" color={colors.onPrimary} style={{ textDecorationLine: 'underline' }}>
            Mở Ví và rút tiền ›
          </T>
        </Pressable>
      </View>

      <Row gap={8} wrap>
        <StatTile
          label="Giá trị đơn"
          value={formatMoney(s.orderValue)}
          hint={`${formatNumber(s.orderCount)} đơn ghi nhận`}
        />
        <StatTile
          label="Tiền shop nhận"
          value={formatMoney(s.sellerReceives)}
          tone="primary"
          hint="Sau phí sàn và trả hàng"
        />
        <StatTile label="Phí sàn" value={formatMoney(s.platformFee)} hint="Đã đảo phần hàng trả" />
        <StatTile
          label="Khoản hoàn"
          value={formatMoney(s.refunded)}
          hint="Đã hoàn xong cho người mua"
        />
        <StatTile
          label="Chuyển sang khả dụng"
          value={formatMoney(s.released)}
          hint="Rút được về ngân hàng"
        />
        <StatTile label="Đã rút" value={formatMoney(s.withdrawn)} hint="Đã chuyển khoản cho shop" />
      </Row>

      <Section title="Tiền theo ngày">
        <T variant="caption">Cột: tiền shop nhận từng ngày</T>
        <DailyBars points={data.daily.map((d) => ({ date: d.date, value: d.sellerReceives }))} />
        {data.daily.some((d) => d.refunded > 0) ? (
          <T variant="caption">
            Khoản hoàn trong khoảng: {formatMoney(data.daily.reduce((a, d) => a + d.refunded, 0))}
          </T>
        ) : null}
      </Section>
    </View>
  );
}
