import { IconBeach, IconHeart, IconPackage, IconStar, IconWallet } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { LoadError } from '@/components/console/empty-state';
import { PANEL } from '@/components/console/list-tools';
import { PageHeader } from '@/components/layout/page-header';
import { SalesOverview, TodoList } from '@/components/reports/overview-parts';
import { formatCount } from '@/components/reports/report-format';
import { ReportSkeleton, StatTile } from '@/components/reports/report-parts';
import { formatRating } from '@/components/reviews/stars';
import type { ShopOverview } from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';

const BASE = '/kenh-nguoi-ban';

/** Kênh người bán › Tổng quan (RPT-03): việc đang chờ, đơn hôm nay và 7 ngày, sản phẩm bán chạy, số dư ví */
export function SellerOverviewPage() {
  const q = useQuery({
    queryKey: ['seller', 'overview'],
    queryFn: () => api<ShopOverview>(`${API.market}/shops/me/reports/overview`),
    refetchInterval: 60_000,
  });
  const wallet = useQuery({
    queryKey: ['seller', 'overview', 'wallet'],
    queryFn: () => api<{ available: number; pending: number }>(`${API.payment}/shops/me/wallet`),
  });
  if (q.isPending) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Tổng quan" />
        <ReportSkeleton />
      </div>
    );
  }
  if (q.isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Tổng quan" />
        <div className={PANEL}>
          <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
        </div>
      </div>
    );
  }
  const { shop, todo, sales } = q.data;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader title="Tổng quan" />
      {shop.vacation && (
        <Link
          to={`${BASE}/cai-dat-ban-hang`}
          className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <IconBeach className="size-5 shrink-0 text-amber-700" />
          <span>
            Shop đang tạm nghỉ nên khách chưa đặt hàng được
            {shop.vacation.until ? `, mở lại ${formatDateTime(shop.vacation.until)}.` : '.'}
          </span>
        </Link>
      )}
      <TodoList
        title="Việc đang chờ shop"
        items={[
          {
            label: 'Đơn chờ xác nhận',
            count: todo.toConfirm,
            to: `${BASE}/don-hang?status=TO_CONFIRM`,
          },
          {
            label: 'Đơn chờ giao cho GHN',
            count: todo.toShip,
            to: `${BASE}/don-hang?status=CONFIRMED`,
          },
          {
            label: 'Người mua xin hủy',
            count: todo.cancelRequested,
            to: `${BASE}/don-hang?status=CANCEL_REQUESTED`,
          },
          {
            label: 'Yêu cầu trả hàng chờ trả lời',
            count: todo.returnsToAnswer,
            to: `${BASE}/tra-hang?status=REQUESTED`,
          },
          {
            label: 'Hàng trả về chờ kiểm',
            count: todo.returnsToCheck,
            to: `${BASE}/tra-hang?status=RECEIVED`,
          },
          {
            label: 'Kiện hoàn chờ xác nhận',
            count: todo.returnedParcels,
            to: `${BASE}/don-hang?status=RETURNED`,
          },
          {
            label: 'Cuộc trò chuyện chưa đọc',
            count: todo.unreadChats,
            to: `${BASE}/tin-nhan`,
          },
          {
            label: 'Đánh giá chưa trả lời',
            count: todo.unrepliedReviews,
            to: `${BASE}/danh-gia?tra-loi=false`,
          },
          {
            label: 'Sản phẩm hết hàng',
            count: todo.outOfStock,
            to: `${BASE}/san-pham?status=ACTIVE`,
          },
          {
            label: 'Sản phẩm bị sàn gỡ',
            count: todo.removedProducts,
            to: `${BASE}/san-pham?status=REMOVED`,
          },
        ]}
      />
      <SalesOverview sales={sales} productLink={(p) => `${BASE}/san-pham/${p.productId}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={IconWallet}
          label="Số dư rút được"
          value={wallet.data ? formatMoney(wallet.data.available) : '—'}
          hint={wallet.data && `Đang chờ ${formatMoney(wallet.data.pending)}`}
        />
        <StatTile
          icon={IconStar}
          label="Sao của shop"
          value={shop.ratingCount > 0 ? formatRating(shop.ratingAvg ?? 0) : '—'}
          hint={`${formatCount(shop.ratingCount)} đánh giá`}
        />
        <StatTile icon={IconHeart} label="Người theo dõi" value={formatCount(shop.followerCount)} />
        <StatTile
          icon={IconPackage}
          label="Sản phẩm đang bán"
          value={formatCount(shop.activeProducts)}
        />
      </div>
    </div>
  );
}
