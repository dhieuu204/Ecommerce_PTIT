/**
 * Tổng quan shop (RPT-03) ở trang đầu Kênh người bán, như apps/web/src/pages/seller/overview.tsx: shop tạm nghỉ,
 * việc đang chờ (bấm là mở danh sách đã lọc), đơn và giá trị đặt hôm nay/7 ngày, bán chạy 7 ngày, số dư, sao.
 */
import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Img, Ionicons, Row, Section, StatTile, T } from '@/components/ui';
import { formatRating } from '@/features/shopping/catalog';
import { DailyBars } from '@/features/reports/daily-bars';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import type { SalesFigures, ShopOverview } from '@/lib/report-types';
import { colors, radius, space } from '@/theme';

/** So với kỳ trước: "+12% so với hôm qua"; kỳ trước bằng 0 thì ghi số kỳ trước */
function changeText(now: number, before: number, what: string): string {
  if (before === 0) return now === 0 ? `Bằng ${what}` : `${what}: 0`;
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? `Bằng ${what}` : `${p > 0 ? '+' : ''}${p}% so với ${what}`;
}

function todoItems(t: ShopOverview['todo']): Array<{ label: string; count: number; href: Href }> {
  const orders = (status: string): Href => ({ pathname: '/seller/orders', params: { status } });
  const returns = (status: string): Href => ({ pathname: '/seller/returns', params: { status } });
  const products = (status: string): Href => ({ pathname: '/seller/products', params: { status } });
  return [
    { label: 'Đơn chờ xác nhận', count: t.toConfirm, href: orders('TO_CONFIRM') },
    { label: 'Đơn chờ giao cho GHN', count: t.toShip, href: orders('CONFIRMED') },
    { label: 'Người mua xin hủy', count: t.cancelRequested, href: orders('CANCEL_REQUESTED') },
    { label: 'Yêu cầu trả hàng chờ trả lời', count: t.returnsToAnswer, href: returns('REQUESTED') },
    { label: 'Hàng trả về chờ kiểm', count: t.returnsToCheck, href: returns('RECEIVED') },
    { label: 'Kiện hoàn chờ xác nhận', count: t.returnedParcels, href: orders('RETURNED') },
    { label: 'Cuộc trò chuyện chưa đọc', count: t.unreadChats, href: '/seller/chat' },
    {
      label: 'Đánh giá chưa trả lời',
      count: t.unrepliedReviews,
      href: { pathname: '/seller/reviews', params: { replied: 'false' } },
    },
    { label: 'Sản phẩm hết hàng', count: t.outOfStock, href: products('ACTIVE') },
    { label: 'Sản phẩm bị sàn gỡ', count: t.removedProducts, href: products('REMOVED') },
  ];
}

export function VacationBanner({ until }: { until: string | null }) {
  return (
    <Pressable
      onPress={() => router.push('/seller/sales-settings')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        backgroundColor: colors.warningSoft,
        borderRadius: radius.md,
        padding: space.md,
      }}
    >
      <Ionicons name="sunny-outline" size={20} color={colors.warning} />
      <T style={{ flex: 1 }}>
        Shop đang tạm nghỉ nên khách chưa đặt hàng được
        {until ? `, mở lại ${formatDateTime(until)}.` : '.'}
      </T>
    </Pressable>
  );
}

export function TodoList({ todo }: { todo: ShopOverview['todo'] }) {
  const open = todoItems(todo).filter((i) => i.count > 0);
  return (
    <Section title="Việc đang chờ shop">
      {open.length === 0 ? (
        <Row gap={6}>
          <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
          <T muted>Không còn việc nào đang chờ.</T>
        </Row>
      ) : (
        open.map((i) => (
          <Pressable
            key={i.label}
            onPress={() => router.push(i.href)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radius.md,
              paddingHorizontal: space.md,
              paddingVertical: 10,
            }}
          >
            <T style={{ flex: 1 }}>{i.label}</T>
            <T variant="subtitle" color={colors.primary}>
              {formatNumber(i.count)}
            </T>
          </Pressable>
        ))
      )}
    </Section>
  );
}

export function SalesOverview({ sales: s }: { sales: SalesFigures }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Đơn hôm nay"
            value={formatNumber(s.today.orderCount)}
            hint={changeText(s.today.orderCount, s.yesterday.orderCount, 'hôm qua')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Giá trị đặt hôm nay"
            value={formatMoney(s.today.orderValue)}
            hint={changeText(s.today.orderValue, s.yesterday.orderValue, 'hôm qua')}
          />
        </View>
      </Row>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Đơn 7 ngày"
            value={formatNumber(s.week.orderCount)}
            hint={changeText(s.week.orderCount, s.previousWeek.orderCount, '7 ngày trước')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Giá trị đặt 7 ngày"
            value={formatMoney(s.week.orderValue)}
            hint={changeText(s.week.orderValue, s.previousWeek.orderValue, '7 ngày trước')}
          />
        </View>
      </Row>
      <Section title="7 ngày gần nhất">
        <DailyBars
          points={s.daily.map((d) => ({ date: d.date, value: d.orderValue }))}
          emptyText="Chưa có đơn nào."
        />
      </Section>
      <Section title="Bán chạy 7 ngày">
        {s.topProducts.length === 0 ? (
          <T muted>Chưa bán được sản phẩm nào.</T>
        ) : (
          s.topProducts.map((p) => (
            <Pressable
              key={p.productId}
              onPress={() => router.push(`/seller/products/${p.productId}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
            >
              <Img uri={p.image} size={40} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{p.name}</T>
                <T variant="caption">Đã bán {formatNumber(p.quantity)}</T>
              </View>
              <T bold>{formatMoney(p.amount)}</T>
            </Pressable>
          ))
        )}
      </Section>
    </View>
  );
}

export function ShopStats({
  shop,
  wallet,
}: {
  shop: ShopOverview['shop'];
  wallet: { available: number; pending: number } | undefined;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Số dư rút được"
            value={wallet ? formatMoney(wallet.available) : '—'}
            hint={wallet ? `Đang chờ ${formatMoney(wallet.pending)}` : undefined}
          />
        </View>
        <View style={{ flex: 1 }}>
          <StatTile
            label="Sao của shop"
            value={shop.ratingCount > 0 ? formatRating(shop.ratingAvg ?? 0) : '—'}
            hint={`${formatNumber(shop.ratingCount)} đánh giá`}
          />
        </View>
      </Row>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <StatTile label="Người theo dõi" value={formatNumber(shop.followerCount)} />
        </View>
        <View style={{ flex: 1 }}>
          <StatTile label="Sản phẩm đang bán" value={formatNumber(shop.activeProducts)} />
        </View>
      </Row>
    </View>
  );
}
