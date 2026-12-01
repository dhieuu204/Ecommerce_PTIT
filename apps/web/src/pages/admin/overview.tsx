import { IconBuildingStore, IconPackage, IconUsers } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { LoadError } from '@/components/console/empty-state';
import { PANEL } from '@/components/console/list-tools';
import { PageHeader } from '@/components/layout/page-header';
import { SalesOverview, TodoList, type TodoItem } from '@/components/reports/overview-parts';
import { formatCount } from '@/components/reports/report-format';
import { ReportSkeleton, StatTile } from '@/components/reports/report-parts';
import { Skeleton } from '@/components/ui/skeleton';
import type {
  AdminMarketOverview,
  ApprovalOverview,
  FinanceOverview,
  UsersOverview,
} from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { Permission } from '@/lib/types';

const KEY = ['admin', 'overview'] as const;
const REFRESH_MS = 60_000;

/**
 * Quản trị › Tổng quan (RPT-03): việc đang chờ theo bộ quyền, đơn và giá trị đặt hàng (SYSTEM, FINANCE), số shop, sản
 * phẩm, người dùng (SYSTEM). Mỗi service trả phần của mình; một service lỗi thì chỉ phần đó báo lỗi.
 */
export function AdminOverviewPage() {
  const me = useCurrentUser();
  const perms = me?.permissions ?? [];
  const has = (p: Permission) => perms.includes(p);
  const market = useQuery({
    queryKey: [...KEY, 'market'],
    queryFn: () => api<AdminMarketOverview>(`${API.market}/admin/reports/overview`),
    refetchInterval: REFRESH_MS,
  });
  const approval = useQuery({
    queryKey: [...KEY, 'approval'],
    queryFn: () => api<ApprovalOverview>(`${API.approval}/admin/overview`),
    refetchInterval: REFRESH_MS,
  });
  const finance = useQuery({
    queryKey: [...KEY, 'finance'],
    queryFn: () => api<FinanceOverview>(`${API.payment}/admin/reports/overview`),
    enabled: has('FINANCE'),
    refetchInterval: REFRESH_MS,
  });
  const users = useQuery({
    queryKey: [...KEY, 'users'],
    queryFn: () => api<UsersOverview>(`${API.user}/admin/users/overview`),
    enabled: has('SYSTEM'),
    refetchInterval: REFRESH_MS,
  });

  const a = approval.data;
  const m = market.data;
  const todo: TodoItem[] = [
    { label: 'Hồ sơ shop chờ duyệt', count: a?.shopApplications ?? 0, to: '/quan-tri/duyet-shop' },
    {
      label: 'Hồ sơ cộng tác viên chờ duyệt',
      count: a?.affiliateApplications ?? 0,
      to: '/quan-tri/duyet-ctv',
    },
    { label: 'Báo cáo vi phạm chờ xử lý', count: a?.reports ?? 0, to: '/quan-tri/bao-cao-vi-pham' },
    {
      label: 'Thương hiệu chờ duyệt',
      count: m?.moderation?.pendingBrands ?? 0,
      to: '/quan-tri/thuong-hieu',
    },
    { label: 'Tranh chấp chờ phân xử', count: a?.disputes ?? 0, to: '/quan-tri/tranh-chap' },
    {
      label: 'Đơn có sự cố vận chuyển',
      count: m?.support?.incidents ?? 0,
      to: '/quan-tri/don-hang?tab=INCIDENT',
    },
    { label: 'Đơn lớn chờ duyệt', count: a?.orderChecks ?? 0, to: '/quan-tri/duyet-don' },
    { label: 'Yêu cầu rút tiền chờ duyệt', count: a?.withdrawals ?? 0, to: '/quan-tri/rut-tien' },
    {
      label: 'Yêu cầu rút chờ chuyển khoản',
      count: finance.data?.withdrawalsToPay ?? 0,
      to: '/quan-tri/rut-tien?tab=PAY',
    },
    {
      label: 'Khoản hoàn cần hoàn tay',
      count: finance.data?.manualRefunds ?? 0,
      to: '/quan-tri/hoan-tien',
    },
    {
      label: 'Điều chỉnh ví chờ duyệt',
      count: a?.adjustments ?? 0,
      to: '/quan-tri/dieu-chinh-vi',
    },
  ];
  const loading =
    market.isPending ||
    approval.isPending ||
    (has('FINANCE') && finance.isPending) ||
    (has('SYSTEM') && users.isPending);
  const failed = [market, approval, finance, users].filter((q) => q.isError);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader title="Tổng quan" />
      {failed.length > 0 && (
        <div className={PANEL}>
          <LoadError
            message="Một phần số liệu chưa tải được."
            onRetry={() => failed.forEach((q) => void q.refetch())}
          />
        </div>
      )}
      {loading ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : (
        failed.length < 4 && <TodoList title="Việc đang chờ bạn" items={todo} />
      )}
      {(m?.platform || users.data) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {users.data && (
            <StatTile
              icon={IconUsers}
              label="Người dùng"
              value={formatCount(users.data.active)}
              hint={`${formatCount(users.data.newThisWeek)} mới trong 7 ngày · ${formatCount(users.data.locked)} bị khóa`}
            />
          )}
          {m?.platform && (
            <>
              <StatTile
                icon={IconBuildingStore}
                label="Shop đang bán"
                value={formatCount(m.platform.activeShops)}
                hint={`${formatCount(m.platform.newShops)} mới trong 7 ngày`}
              />
              <StatTile
                icon={IconBuildingStore}
                label="Shop bị đình chỉ"
                value={formatCount(m.platform.suspendedShops)}
              />
              <StatTile
                icon={IconPackage}
                label="Sản phẩm đang bán"
                value={formatCount(m.platform.activeProducts)}
              />
            </>
          )}
        </div>
      )}
      {m?.sales ? (
        <SalesOverview sales={m.sales} showShop productLink={(p) => `/san-pham/${p.productId}`} />
      ) : (
        market.isPending && (has('SYSTEM') || has('FINANCE')) && <ReportSkeleton />
      )}
    </div>
  );
}
