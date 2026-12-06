import { IconBell, IconChecks, IconLoader2 } from '@tabler/icons-react';
import { useSearchParams } from 'react-router';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { Pager } from '@/components/console/pager';
import { useOpenNotification } from '@/components/notifications/notification-bell';
import { NotificationItem } from '@/components/notifications/notification-item';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useNotifications,
  useReadNotifications,
  useUnreadNotifications,
} from '@/hooks/use-notifications';
import type { NotificationArea } from '@/lib/chat-types';
import { cn } from '@/lib/utils';
import { useTitle } from '@/hooks/use-site';

const PAGE_SIZE = 20;

/** Thông báo của Kênh người bán và khu Cộng tác viên (tài liệu 28) */
export const SellerNotificationsPage = () => <NotificationsPage area="SELLER" />;
export const AffiliateNotificationsPage = () => <NotificationsPage area="AFFILIATE" />;

/** Thông báo của một khu (MSG-02, tài liệu 28): mới nhất trước, lọc chưa đọc. Mặc định khu mua hàng */
export function NotificationsPage({ area = 'BUYER' }: { area?: NotificationArea }) {
  useTitle('Thông báo');
  const [params, setParams] = useSearchParams();
  const unreadOnly = params.get('loc') === 'chua-doc';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useNotifications({ area, page, pageSize: PAGE_SIZE, unread: unreadOnly });
  const unread = useUnreadNotifications(area);
  const { all } = useReadNotifications(area);
  const open = useOpenNotification(area);
  const set = (next: { loc?: string | null; page?: number }) => {
    const p = new URLSearchParams(params);
    if ('loc' in next) {
      if (next.loc) p.set('loc', next.loc);
      else p.delete('loc');
      p.delete('page');
    }
    if (next.page) p.set('page', String(next.page));
    setParams(p, { replace: true });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)] px-4 py-4 md:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-charcoal">Thông báo</h1>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!unread.data || all.isPending}
            onClick={() => all.mutate()}
          >
            {all.isPending ? <IconLoader2 className="animate-spin" /> : <IconChecks />}
            Đánh dấu đã đọc tất cả
          </Button>
        </div>
        <div className="mt-3 flex gap-2" role="radiogroup">
          {[
            { value: null, label: 'Tất cả' },
            { value: 'chua-doc', label: `Chưa đọc${unread.data ? ` (${unread.data})` : ''}` },
          ].map((f) => {
            const active = (f.value === 'chua-doc') === unreadOnly;
            return (
              <button
                key={f.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ loc: f.value })}
                className={cn(
                  'shrink-0 rounded-lg border px-3 py-1 text-xs transition',
                  active
                    ? 'border-navy bg-champagne-50 font-semibold text-navy'
                    : 'border-ink/[0.06] bg-card text-ink/70 hover:border-champagne',
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {list.isPending ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : list.isError ? (
        <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        </div>
      ) : list.data.items.length === 0 ? (
        <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
          <EmptyState
            icon={IconBell}
            title={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
            text="Khi đơn hàng, trả hàng hay tin nhắn có cập nhật, thông báo sẽ hiện ở đây."
          />
        </div>
      ) : (
        <>
          <div className="divide-y divide-ink/[0.06] overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
            {list.data.items.map((n) => (
              <NotificationItem key={n.id} n={n} onOpen={open} />
            ))}
          </div>
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.data.total}
            onChange={(p) => set({ page: p })}
          />
        </>
      )}
    </div>
  );
}
