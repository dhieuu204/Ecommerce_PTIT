import { IconHistory, IconMessage2, IconPhoto } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { nativeSelectClass } from '@/components/console/form-field';
import { FilterTabs, PANEL, SearchInput, useListParams } from '@/components/console/list-tools';
import { Pager } from '@/components/console/pager';
import { PageHeader } from '@/components/layout/page-header';
import { ReviewImages } from '@/components/reviews/review-images';
import { Stars } from '@/components/reviews/stars';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/user-avatar';
import type { AdminReviewRow } from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DecisionHistory, ModerationDialog, type ModerationTarget } from './moderation-parts';

const PAGE_SIZE = 20;
const reviewsKey = ['admin', 'reviews'] as const;
type Tab = 'ALL' | 'SHOWN' | 'REMOVED';

const nameOf = (r: AdminReviewRow) =>
  `${r.rating} sao của ${r.buyer.name}${r.content ? `: "${r.content}"` : ` cho ${r.product.name}`}`;

/**
 * Quản trị › Đánh giá (MOD-03, bộ quyền MODERATION): mọi đánh giá trên sàn; gỡ hoặc khôi phục kèm lý do, sao của
 * sản phẩm và shop tự tính lại.
 */
export function AdminReviewsPage() {
  const { params, update, page } = useListParams();
  const tab = (params.get('tab') ?? 'ALL') as Tab;
  const q = params.get('q') ?? '';
  const rating = params.get('sao') ?? '';
  const withImages = params.get('anh') === '1';
  const me = useCurrentUser();
  const [target, setTarget] = useState<ModerationTarget | null>(null);
  const [history, setHistory] = useState<AdminReviewRow | null>(null);
  const list = useQuery({
    queryKey: [...reviewsKey, { tab, q, rating, withImages, page }],
    queryFn: () =>
      api<Page<AdminReviewRow>>(`${API.market}/admin/reviews`, {
        query: {
          removed: tab === 'ALL' ? undefined : tab === 'REMOVED' ? 'true' : 'false',
          q: q || undefined,
          rating: rating || undefined,
          withImages: withImages ? 'true' : undefined,
          page,
          pageSize: PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Kiểm duyệt' }, { label: 'Đánh giá' }]}
        title="Đánh giá"
        description="Mọi đánh giá trên sàn. Gỡ đánh giá vi phạm kèm lý do, sao của sản phẩm và shop tự tính lại."
      />
      <div className={PANEL}>
        <div className="flex flex-col gap-3 border-b px-4 pt-2 lg:flex-row lg:items-end lg:justify-between md:px-5">
          <FilterTabs
            label="Trạng thái đánh giá"
            value={tab}
            onChange={(v) => update({ tab: v === 'ALL' ? null : v })}
            tabs={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'SHOWN', label: 'Đang hiện' },
              { value: 'REMOVED', label: 'Đã gỡ' },
            ]}
          />
          <div className="mb-3 flex flex-wrap items-center gap-2 lg:mb-2.5">
            <select
              value={rating}
              onChange={(e) => update({ sao: e.target.value || null })}
              aria-label="Lọc theo số sao"
              className={cn(nativeSelectClass, 'h-9 w-32')}
            >
              <option value="">Mọi mức sao</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} sao
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={withImages}
              onClick={() => update({ anh: withImages ? null : '1' })}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition',
                withImages
                  ? 'border-navy bg-champagne-50 font-medium text-navy'
                  : 'border-ink/15 text-ink/70 hover:border-navy/40',
              )}
            >
              <IconPhoto className="size-4" /> Có ảnh
            </button>
            <SearchInput
              value={q}
              onChange={(v) => update({ q: v || null })}
              placeholder="Nội dung, người viết, sản phẩm, shop"
              className="w-full sm:w-72"
            />
          </div>
        </div>
        {list.isPending ? (
          <div className="space-y-3 p-4 md:p-5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={IconMessage2} title="Không có đánh giá nào" />
        ) : (
          <ul className={cn('divide-y transition-opacity', list.isFetching && 'opacity-70')}>
            {rows.map((r) => {
              const mine = r.shop.ownerId === me?.id || r.buyer.id === me?.id;
              return (
                <li key={r.id} className="flex gap-3 px-4 py-4 md:px-5">
                  <UserAvatar name={r.buyer.name} src={r.buyer.avatarUrl} className="ring-0" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-charcoal">{r.buyer.name}</span>
                      <Stars value={r.rating} />
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(r.createdAt)}
                        {r.edited && ' · Đã sửa'}
                      </span>
                      {r.removed && <StatusBadge tone="danger">Đã gỡ</StatusBadge>}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      <Link
                        to={`/quan-tri/san-pham?q=${encodeURIComponent(r.product.name)}`}
                        className="hover:text-navy"
                      >
                        {r.product.name}
                      </Link>{' '}
                      ·{' '}
                      <Link to={`/quan-tri/shop/${r.shop.id}`} className="hover:text-navy">
                        {r.shop.name}
                      </Link>{' '}
                      · đơn {r.shopOrderCode}
                    </div>
                    {r.content && (
                      <p
                        className={cn(
                          'mt-2 leading-6 break-words whitespace-pre-line',
                          r.removed ? 'text-ink/50' : 'text-ink/85',
                        )}
                      >
                        {r.content}
                      </p>
                    )}
                    <ReviewImages images={r.images} className="mt-2" />
                    {r.sellerReply && (
                      <p className="mt-2 rounded-lg bg-page px-3 py-2 text-xs leading-5 text-ink/75">
                        Shop trả lời: {r.sellerReply}
                      </p>
                    )}
                    {r.removed && r.removedReason && (
                      <p className="mt-2 text-xs text-red-700">Lý do gỡ: {r.removedReason}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {mine ? (
                        <span className="text-xs text-muted-foreground">
                          Đánh giá của bạn hoặc về shop của bạn
                        </span>
                      ) : r.removed ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-lg"
                          onClick={() =>
                            setTarget({ id: r.id, name: nameOf(r), action: 'RESTORE' })
                          }
                        >
                          Khôi phục
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-lg text-red-700 hover:bg-red-50 hover:text-red-700"
                          onClick={() => setTarget({ id: r.id, name: nameOf(r), action: 'REMOVE' })}
                        >
                          Gỡ
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="rounded-lg text-ink/60"
                        onClick={() => setHistory(r)}
                      >
                        <IconHistory className="size-4" /> Lịch sử
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {list.data && list.data.total > 0 && (
          <div className="border-t px-4 py-3 md:px-5">
            <Pager
              page={page}
              pageSize={PAGE_SIZE}
              total={list.data.total}
              onChange={(p) => update({ page: p > 1 ? String(p) : null })}
            />
          </div>
        )}
      </div>
      <ModerationDialog
        kind="reviews"
        target={target}
        onClose={() => setTarget(null)}
        listKey={reviewsKey}
      />
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-charcoal">Lịch sử kiểm duyệt</DialogTitle>
            <DialogDescription className="line-clamp-2">
              {history && nameOf(history)}
            </DialogDescription>
          </DialogHeader>
          {history && <DecisionHistory kind="reviews" id={history.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
