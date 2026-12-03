import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Img,
  Loading,
  Row,
  Screen,
  Section,
  StatTile,
  T,
  Tabs,
} from '@/components/ui';
import { todayVn } from '@/features/admin/vn-time';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import type { AdminFinanceReport, AdminOperationsReport, BalanceView } from '@/lib/report-types';
import { colors } from '@/theme';

type Tab = 'OPS' | 'FIN';
const PRESETS = [7, 30, 90] as const;
const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const rangeDays = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
const count = (n: number) => n.toLocaleString('vi-VN');
/** Phần nghìn → phần trăm: 125 → "12,5%" */
const perMille = (v: number) => `${(v / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

const OPS_FORMULAS: Array<[string, string]> = [
  [
    'Số đơn, giá trị đặt hàng',
    'Đơn của từng shop đặt trong khoảng ngày (giờ Việt Nam), gồm cả đơn đang xử lý và đơn bị hủy; không tính đơn trả trước chưa thanh toán đã hết hạn. Giá trị = tổng tiền hàng.',
  ],
  [
    'Doanh số',
    'Của đơn đang ở trạng thái hoàn tất: tiền hàng trừ giảm giá của shop, trừ tiền hàng của món đã trả và đã được hoàn tiền.',
  ],
  ['Tỉ lệ hủy', 'Số đơn bị hủy chia cho số đơn.'],
  ['Tỉ lệ trả hàng', 'Số đơn có yêu cầu trả hàng đã hoàn tiền chia cho số đơn đã giao tới tay người mua.'],
  ['Sản phẩm bán chạy', 'Số lượng trong các đơn không bị hủy, giá lúc đặt.'],
  ['Hiệu quả voucher', 'Đơn không bị hủy có dùng mã: số đơn, tổng tiền giảm, tổng tiền hàng.'],
];

const FIN_FORMULAS: Array<[string, string]> = [
  [
    'Đơn ghi nhận, giá trị đơn',
    'Đơn người mua đã trả tiền trong khoảng (trả trước: lúc thanh toán; COD: lúc giao). Giá trị = tổng số người mua đã trả.',
  ],
  [
    'Tiền thực thu',
    'Thanh toán VNPay thành công trong khoảng cộng tiền COD đã đối soát khớp với GHN trong khoảng.',
  ],
  ['Khoản hoàn', 'Khoản hoàn đã xong trong khoảng, qua cổng hoặc admin hoàn tay.'],
  [
    'Phí sàn, trợ giá voucher sàn',
    'Của các đơn ghi nhận không bị hủy hay giao thất bại; phí sàn đã đảo phần hàng trả.',
  ],
  ['Phải trả seller', 'Số dư hiện tại của mọi ví seller: đang giữ + khả dụng + đang khóa.'],
  ['Đã chi cho seller', 'Yêu cầu rút tiền đã chuyển khoản trong khoảng.'],
];

/**
 * Quản trị › Báo cáo của cả sàn: vận hành (SYSTEM hoặc FINANCE), tài chính (chỉ FINANCE: tab ẩn với admin
 * không có bộ này). Biểu đồ vẽ bằng thanh ngang đơn giản (app không dùng thư viện biểu đồ).
 */
export default function AdminReportsScreen() {
  const perms = useCurrentUser()?.permissions ?? [];
  const canFinance = perms.includes('FINANCE');
  const canModerate = perms.includes('MODERATION');
  const [tab, setTab] = useState<Tab>('OPS');
  const today = todayVn();
  const [from, setFrom] = useState(todayVn(-29));
  const [to, setTo] = useState(today);
  const [fromText, setFromText] = useState(from);
  const [toText, setToText] = useState(to);

  const rangeError = !isDay(fromText) || !isDay(toText)
    ? 'Nhập ngày dạng YYYY-MM-DD.'
    : fromText > toText
      ? 'Ngày bắt đầu phải trước ngày kết thúc.'
      : toText > today
        ? 'Không chọn ngày trong tương lai.'
        : rangeDays(fromText, toText) > MAX_RANGE_DAYS
          ? `Khoảng tối đa ${MAX_RANGE_DAYS} ngày.`
          : null;
  const range = { from, to };
  const preset = to === today ? PRESETS.find((n) => from === todayVn(-(n - 1))) : undefined;

  function setRange(f: string, t: string) {
    setFrom(f);
    setTo(t);
    setFromText(f);
    setToText(t);
  }

  const operations = useQuery({
    queryKey: ['admin', 'reports', 'operations', range],
    queryFn: () => api<AdminOperationsReport>(`${API.market}/admin/reports/operations`, { query: range }),
    enabled: tab === 'OPS',
    placeholderData: keepPreviousData,
  });
  const finance = useQuery({
    queryKey: ['admin', 'reports', 'finance', range],
    queryFn: () => api<AdminFinanceReport>(`${API.payment}/admin/reports/finance`, { query: range }),
    enabled: tab === 'FIN' && canFinance,
    placeholderData: keepPreviousData,
  });
  const q = tab === 'OPS' ? operations : finance;

  return (
    <RequirePermission any={['SYSTEM', 'FINANCE']}>
      <Stack.Screen options={{ title: 'Báo cáo của sàn' }} />
      <Screen
        onRefresh={() => void q.refetch()}
        refreshing={q.isRefetching}
      >
        <T variant="caption">Vận hành và tài chính của toàn sàn theo khoảng ngày, giờ Việt Nam.</T>
        {canFinance ? (
          <Tabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'OPS', label: 'Vận hành' },
              { value: 'FIN', label: 'Tài chính' },
            ]}
          />
        ) : null}
        <Row wrap gap={6}>
          {PRESETS.map((n) => (
            <Chip key={n} label={`${n} ngày`} active={preset === n} onPress={() => setRange(todayVn(-(n - 1)), today)} />
          ))}
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Field
              label="Từ ngày"
              value={fromText}
              onChangeText={setFromText}
              placeholder="YYYY-MM-DD"
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              onEndEditing={() => !rangeError && setRange(fromText, toText)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Đến ngày"
              value={toText}
              onChangeText={setToText}
              placeholder="YYYY-MM-DD"
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              onEndEditing={() => !rangeError && setRange(fromText, toText)}
            />
          </View>
        </Row>
        {rangeError ? (
          <T variant="caption" color={colors.danger}>
            {rangeError}
          </T>
        ) : null}

        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : tab === 'OPS' && operations.data ? (
          <OperationsView data={operations.data} canModerate={canModerate} />
        ) : tab === 'FIN' && finance.data ? (
          <FinanceView data={finance.data} />
        ) : null}
      </Screen>
    </RequirePermission>
  );
}

function OperationsView({ data, canModerate }: { data: AdminOperationsReport; canModerate: boolean }) {
  const s = data.summary;
  return (
    <>
      <Row wrap>
        <StatTile
          label="Giá trị đặt hàng"
          value={formatMoney(s.orderValue)}
          tone="primary"
          hint={s.orderCount > 0 ? `Trung bình ${formatMoney(Math.round(s.orderValue / s.orderCount))}/đơn` : 'Chưa có đơn'}
        />
        <StatTile label="Số đơn" value={count(s.orderCount)} hint={`Từ ${count(data.shopCount)} shop`} />
        <StatTile label="Đơn hoàn tất" value={count(s.completedCount)} hint={`Đã giao ${count(s.deliveredCount)} đơn`} />
        <StatTile label="Doanh số" value={formatMoney(s.revenue)} hint="Của đơn hoàn tất, sau giảm giá và trả hàng" />
        <StatTile
          label="Tỉ lệ hủy"
          value={perMille(s.cancelRate)}
          hint={`${count(s.cancelledCount)} / ${count(s.orderCount)} đơn bị hủy`}
        />
        <StatTile
          label="Tỉ lệ trả hàng"
          value={perMille(s.returnRate)}
          hint={`${count(s.returnedCount)} / ${count(s.deliveredCount)} đơn đã giao được hoàn tiền trả hàng`}
        />
        <StatTile label="Shop có đơn" value={count(data.shopCount)} hint="Số shop có ít nhất một đơn trong khoảng" />
      </Row>

      <Section title="Đơn hàng theo ngày">
        <T variant="caption">Thanh: giá trị đặt hàng · số bên phải: số đơn</T>
        <DailyBars
          rows={data.daily.map((d) => ({ date: d.date, value: d.orderValue, extra: `${count(d.orderCount)} đơn`, any: d.orderCount > 0 }))}
          empty="Chưa có đơn nào trong khoảng ngày này."
        />
      </Section>

      <Section title="10 shop hàng đầu">
        <T variant="caption">Xếp theo giá trị đặt hàng</T>
        {data.topShops.length === 0 ? <T muted>Chưa có dữ liệu.</T> : null}
        {data.topShops.map((sh, i) => (
          <Pressable
            key={sh.shopId}
            disabled={!canModerate}
            onPress={() => router.push(`/admin/shops/${sh.shopId}`)}
            style={{ paddingVertical: 6, gap: 2 }}
          >
            <Row between>
              <T bold color={canModerate ? colors.info : undefined} style={{ flex: 1 }} numberOfLines={1}>
                {i + 1}. {sh.name}
              </T>
              <T bold>{formatMoney(sh.orderValue)}</T>
            </Row>
            <T variant="caption">
              {count(sh.orderCount)} đơn · doanh số {formatMoney(sh.revenue)}
            </T>
            <Bar ratio={data.topShops[0]?.orderValue ? sh.orderValue / data.topShops[0].orderValue : 0} />
          </Pressable>
        ))}
      </Section>

      <Section title="Sản phẩm bán chạy">
        <T variant="caption">10 sản phẩm bán nhiều nhất (đơn không bị hủy)</T>
        {data.topProducts.length === 0 ? <T muted>Chưa có dữ liệu.</T> : null}
        {data.topProducts.map((p, i) => (
          <Pressable key={p.productId} onPress={() => router.push(`/product/${p.productId}`)}>
            <Row style={{ paddingVertical: 6 }}>
              <T bold>{i + 1}</T>
              <Img uri={p.image} size={44} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={2}>{p.name}</T>
                <T variant="caption">
                  {p.shopName} · đã bán {count(p.quantity)}
                </T>
              </View>
              <T bold>{formatMoney(p.amount)}</T>
            </Row>
          </Pressable>
        ))}
      </Section>

      <Section title="Hiệu quả voucher">
        <T variant="caption">Voucher sàn và voucher shop</T>
        {data.vouchers.length === 0 ? <T muted>Chưa có đơn dùng voucher.</T> : null}
        {data.vouchers.map((v) => (
          <View key={v.voucherId} style={{ paddingVertical: 6, gap: 2 }}>
            <Row between>
              <T bold>
                {v.code} · {v.scope === 'PLATFORM' ? 'Sàn' : v.shopName ?? 'Shop'}
              </T>
              <T>{count(v.orderCount)} đơn</T>
            </Row>
            <T variant="caption">
              {v.name} · giảm {formatMoney(v.discountTotal)} · tiền hàng {formatMoney(v.orderValue)}
            </T>
          </View>
        ))}
      </Section>

      <Formulas items={OPS_FORMULAS} />
    </>
  );
}

function FinanceView({ data }: { data: AdminFinanceReport }) {
  const s = data.summary;
  return (
    <>
      <Row wrap>
        <StatTile
          label="Tiền thực thu"
          value={formatMoney(s.collected)}
          tone="primary"
          hint={`VNPay ${formatMoney(s.collectedVnpay)} · COD ${formatMoney(s.collectedCod)}`}
        />
        <StatTile label="Giá trị đơn" value={formatMoney(s.orderValue)} hint={`${count(s.orderCount)} đơn ghi nhận`} />
        <StatTile label="Khoản hoàn" value={formatMoney(s.refunded)} hint="Qua cổng và hoàn tay" />
        <StatTile label="Phí sàn" value={formatMoney(s.platformFee)} hint="Đã đảo phần hàng trả" />
        <StatTile label="Trợ giá voucher sàn" value={formatMoney(s.platformSubsidy)} hint="Sàn chịu" />
        <StatTile label="Đã chi cho seller" value={formatMoney(s.paidToSellers)} hint="Yêu cầu rút đã chuyển khoản" />
      </Row>

      <Section title="Phải trả seller (hiện tại)">
        <T variant="subtitle">{formatMoney(s.payableToSellers)}</T>
        <Balance b={data.payable} />
      </Section>

      <Section title="Dòng tiền theo ngày">
        <T variant="caption">Thanh: tiền thực thu · bên dưới: khoản hoàn, phí sàn</T>
        <DailyBars
          rows={data.daily.map((d) => ({
            date: d.date,
            value: d.collected,
            extra: `hoàn ${formatMoney(d.refunded)} · phí ${formatMoney(d.platformFee)}`,
            any: d.collected !== 0 || d.refunded !== 0 || d.platformFee !== 0,
          }))}
          empty="Chưa có tiền vào, khoản hoàn hay phí sàn nào trong khoảng ngày này."
        />
      </Section>

      <Formulas items={FIN_FORMULAS} />
    </>
  );
}

/** Thanh ngang tỉ lệ */
function Bar({ ratio, color = colors.primary }: { ratio: number; color?: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.bg, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

/** Biểu đồ theo ngày dạng danh sách thanh ngang, mới nhất ở trên; bỏ ngày không có số liệu */
function DailyBars({
  rows,
  empty,
}: {
  rows: Array<{ date: string; value: number; extra: string; any: boolean }>;
  empty: string;
}) {
  const shown = rows.filter((r) => r.any).reverse();
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (shown.length === 0) return <EmptyState icon="bar-chart-outline" title={empty} />;
  return (
    <View style={{ gap: 8 }}>
      {shown.map((r) => (
        <View key={r.date} style={{ gap: 2 }}>
          <Row between>
            <T variant="caption">{dayLabel(r.date)}</T>
            <T variant="caption">
              {formatMoney(r.value)} · {r.extra}
            </T>
          </Row>
          <Bar ratio={max ? r.value / max : 0} />
        </View>
      ))}
    </View>
  );
}

function Balance({ b }: { b: BalanceView }) {
  const parts: Array<[string, number, string]> = [
    ['Đang giữ', b.pending, colors.warning],
    ['Khả dụng', b.available, colors.success],
    ['Đang khóa', b.locked, colors.muted],
  ];
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.bg }}>
        {parts.map(([label, v, c]) => (
          <View key={label} style={{ flex: b.total ? v / b.total : 0, backgroundColor: c }} />
        ))}
      </View>
      {parts.map(([label, v, c]) => (
        <Row key={label} between>
          <Row gap={6}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />
            <T variant="caption">{label}</T>
          </Row>
          <T>{formatMoney(v)}</T>
        </Row>
      ))}
    </View>
  );
}

function Formulas({ items }: { items: Array<[string, string]> }) {
  const [open, setOpen] = useState(false);
  return (
    <Section title="Cách tính" right={<Chip label={open ? 'Ẩn' : 'Xem'} active={open} onPress={() => setOpen(!open)} />}>
      {open
        ? items.map(([k, v]) => (
            <View key={k} style={{ gap: 2, paddingVertical: 4 }}>
              <T bold>{k}</T>
              <T variant="caption">{v}</T>
            </View>
          ))
        : null}
    </Section>
  );
}
