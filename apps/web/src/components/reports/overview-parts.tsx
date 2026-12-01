import { IconCircleCheck, IconCoin, IconReceipt } from '@tabler/icons-react';
import { Link } from 'react-router';
import type { SalesFigures } from '@/lib/admin-content-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CHART_COLORS, DailyChart, type ChartSeries } from './daily-chart';
import { formatCount } from './report-format';
import { ReportSection, StatTile, TopProductsTable } from './report-parts';

/** Một việc đang chờ: số lượng và trang xử lý */
export interface TodoItem {
  label: string;
  count: number;
  to: string;
}

/** Việc đang chờ: việc có số lượng đứng trước; không còn việc nào thì báo đã xong */
export function TodoList({ items, title }: { items: TodoItem[]; title: string }) {
  const open = items.filter((i) => i.count > 0);
  return (
    <ReportSection title={title}>
      {open.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink/65">
          <IconCircleCheck className="size-5 text-emerald-600" /> Không còn việc nào đang chờ.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((i) => (
            <li key={i.label}>
              <Link
                to={i.to}
                className="flex h-full items-center justify-between gap-3 rounded-lg border border-ink/10 px-4 py-3 text-sm text-ink transition hover:border-navy/40 hover:bg-champagne-50/50"
              >
                <span className="min-w-0">{i.label}</span>
                <span className="shrink-0 text-lg font-bold text-navy tabular-nums">
                  {formatCount(i.count)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ReportSection>
  );
}

const SERIES: Array<ChartSeries<'orderValue' | 'orderCount'>> = [
  {
    key: 'orderValue',
    label: 'Giá trị đặt hàng',
    kind: 'bar',
    color: CHART_COLORS.navy,
    unit: 'money',
  },
  {
    key: 'orderCount',
    label: 'Số đơn',
    kind: 'line',
    color: CHART_COLORS.champagne,
    unit: 'count',
    axis: 'right',
  },
];

/** So với kỳ trước: "+12%", "-5%"; kỳ trước bằng 0 thì ghi số kỳ trước */
export function changeText(now: number, before: number, what: string): string {
  if (before === 0) return now === 0 ? `Bằng ${what}` : `${what}: 0`;
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? `Bằng ${what}` : `${p > 0 ? '+' : ''}${p}% so với ${what}`;
}

/** Đơn và tiền hàng hôm nay, 7 ngày, kèm biểu đồ và sản phẩm bán chạy */
export function SalesOverview({
  sales,
  showShop,
  productLink,
  className,
}: {
  sales: SalesFigures;
  showShop?: boolean;
  productLink?: React.ComponentProps<typeof TopProductsTable>['productLink'];
  className?: string;
}) {
  const s = sales;
  return (
    <div className={cn('space-y-4', className)}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={IconReceipt}
          label="Đơn hôm nay"
          value={formatCount(s.today.orderCount)}
          hint={changeText(s.today.orderCount, s.yesterday.orderCount, 'hôm qua')}
        />
        <StatTile
          icon={IconCoin}
          label="Giá trị đặt hôm nay"
          value={formatMoney(s.today.orderValue)}
          hint={changeText(s.today.orderValue, s.yesterday.orderValue, 'hôm qua')}
        />
        <StatTile
          icon={IconReceipt}
          label="Đơn 7 ngày"
          value={formatCount(s.week.orderCount)}
          hint={changeText(s.week.orderCount, s.previousWeek.orderCount, '7 ngày trước')}
        />
        <StatTile
          icon={IconCoin}
          label="Giá trị đặt 7 ngày"
          value={formatMoney(s.week.orderValue)}
          hint={changeText(s.week.orderValue, s.previousWeek.orderValue, '7 ngày trước')}
        />
      </div>
      <ReportSection title="7 ngày gần nhất">
        <DailyChart data={s.daily} series={SERIES} height={260} emptyText="Chưa có đơn nào." />
      </ReportSection>
      <ReportSection title="Bán chạy 7 ngày">
        <TopProductsTable items={s.topProducts} showShop={showShop} productLink={productLink} />
      </ReportSection>
    </div>
  );
}
