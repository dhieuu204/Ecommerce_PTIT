import { IconExternalLink, IconPackage, IconPhotoOff } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { FilterTabs, PANEL, SearchInput, useListParams } from '@/components/console/list-tools';
import { Pager } from '@/components/console/pager';
import { PageHeader } from '@/components/layout/page-header';
import { formatRating } from '@/components/reviews/stars';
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
import type {
  AdminProductDetail,
  AdminProductPage,
  AdminProductRow,
  ProductStatus,
} from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DecisionHistory, ModerationDialog, type ModerationTarget } from './moderation-parts';

const PAGE_SIZE = 20;
const productsKey = ['admin', 'products'] as const;
type Tab = ProductStatus | 'ALL';

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  if (status === 'ACTIVE') return <StatusBadge tone="success">Đang bán</StatusBadge>;
  if (status === 'HIDDEN') return <StatusBadge tone="neutral">Người bán ẩn</StatusBadge>;
  return <StatusBadge tone="danger">Đã gỡ</StatusBadge>;
}

const price = (p: AdminProductRow) =>
  p.minPrice === p.maxPrice
    ? formatMoney(p.minPrice)
    : `${formatMoney(p.minPrice)} – ${formatMoney(p.maxPrice)}`;

/**
 * Quản trị › Sản phẩm (MOD-02, bộ quyền MODERATION): mọi sản phẩm trên sàn kể cả hàng ẩn và hàng đã gỡ; gỡ hoặc
 * khôi phục kèm lý do, không cần có báo cáo.
 */
export function AdminProductsPage() {
  const { params, update, page } = useListParams();
  const status = (params.get('status') ?? 'ALL') as Tab;
  const q = params.get('q') ?? '';
  const shopId = params.get('shop');
  const me = useCurrentUser();
  const [viewing, setViewing] = useState<string | null>(null);
  const [target, setTarget] = useState<ModerationTarget | null>(null);
  const list = useQuery({
    queryKey: [...productsKey, { status, q, page, shopId }],
    queryFn: () =>
      api<AdminProductPage>(`${API.market}/admin/products`, {
        query: {
          status: status === 'ALL' ? undefined : status,
          q: q || undefined,
          shopId: shopId ?? undefined,
          page,
          pageSize: PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const counts = list.data?.counts;
  const rows = list.data?.items ?? [];
  const shopName = shopId ? rows.find((r) => r.shop.id === shopId)?.shop.name : undefined;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Kiểm duyệt' }, { label: 'Sản phẩm' }]}
        title="Sản phẩm"
        description="Mọi sản phẩm trên sàn. Gỡ sản phẩm vi phạm kèm lý do, không cần chờ báo cáo."
      />
      <div className={PANEL}>
        <div className="flex flex-col gap-3 border-b px-4 pt-2 md:flex-row md:items-end md:justify-between md:px-5">
          <FilterTabs
            label="Trạng thái sản phẩm"
            value={status}
            onChange={(v) => update({ status: v === 'ALL' ? null : v })}
            tabs={[
              {
                value: 'ALL',
                label: 'Tất cả',
                count: counts && counts.ACTIVE + counts.HIDDEN + counts.REMOVED,
              },
              { value: 'ACTIVE', label: 'Đang bán', count: counts?.ACTIVE },
              { value: 'HIDDEN', label: 'Người bán ẩn', count: counts?.HIDDEN },
              { value: 'REMOVED', label: 'Đã gỡ', count: counts?.REMOVED, alert: true },
            ]}
          />
          <SearchInput
            value={q}
            onChange={(v) => update({ q: v || null })}
            placeholder="Tên sản phẩm hoặc tên shop"
            className="mb-3 md:mb-2.5 md:w-72"
          />
        </div>
        {shopId && (
          <div className="flex items-center gap-3 border-b bg-page px-4 py-2 text-sm md:px-5">
            <span className="min-w-0 truncate">
              Chỉ sản phẩm của <b className="font-semibold">{shopName ?? 'một shop'}</b>
            </span>
            <button
              type="button"
              onClick={() => update({ shop: null })}
              className="shrink-0 font-medium text-navy hover:underline"
            >
              Bỏ lọc
            </button>
          </div>
        )}
        {list.isPending ? (
          <div className="space-y-3 p-4 md:p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={IconPackage}
            title={q ? 'Không có sản phẩm khớp từ khóa' : 'Không có sản phẩm nào'}
          />
        ) : (
          <ul className={cn('divide-y transition-opacity', list.isFetching && 'opacity-70')}>
            {rows.map((p) => (
              <li
                key={p.id}
                className="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-center md:px-5"
              >
                <button
                  type="button"
                  onClick={() => setViewing(p.id)}
                  className="group flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <Thumb url={p.image} className="size-14" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-semibold text-charcoal transition group-hover:text-navy">
                      {p.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {p.shop.name} · {p.category}
                      {p.brand && ` · ${p.brand}`}
                    </span>
                    {p.status === 'REMOVED' && p.removedReason && (
                      <span className="mt-1 line-clamp-2 block text-xs text-red-700">
                        Lý do: {p.removedReason}
                      </span>
                    )}
                  </span>
                </button>
                <div className="flex items-center justify-between gap-4 md:justify-end">
                  <div className="text-sm md:w-52 md:text-right">
                    <div className="font-medium text-charcoal tabular-nums">{price(p)}</div>
                    <div className="text-xs text-muted-foreground">
                      Còn {p.available.toLocaleString('vi-VN')} · bán{' '}
                      {p.soldCount.toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div className="md:w-28">
                    <ProductStatusBadge status={p.status} />
                  </div>
                  <div className="flex gap-1.5 md:w-28 md:justify-end">
                    <Actions row={p} mine={p.shop.ownerId === me?.id} onAct={setTarget} />
                  </div>
                </div>
              </li>
            ))}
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
      <DetailDialog
        id={viewing}
        onClose={() => setViewing(null)}
        meId={me?.id}
        onAct={(t) => {
          setViewing(null);
          setTarget(t);
        }}
      />
      <ModerationDialog
        kind="products"
        target={target}
        onClose={() => setTarget(null)}
        listKey={productsKey}
      />
    </div>
  );
}

function Actions({
  row,
  mine,
  onAct,
}: {
  row: AdminProductRow;
  mine: boolean;
  onAct: (t: ModerationTarget) => void;
}) {
  if (mine) return <span className="text-xs text-muted-foreground">Shop của bạn</span>;
  return row.status === 'REMOVED' ? (
    <Button
      size="sm"
      variant="outline"
      className="rounded-lg"
      onClick={() => onAct({ id: row.id, name: row.name, action: 'RESTORE' })}
    >
      Khôi phục
    </Button>
  ) : (
    <Button
      size="sm"
      variant="outline"
      className="rounded-lg text-red-700 hover:bg-red-50 hover:text-red-700"
      onClick={() => onAct({ id: row.id, name: row.name, action: 'REMOVE' })}
    >
      Gỡ
    </Button>
  );
}

function Thumb({ url, className }: { url: string | null; className?: string }) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white',
        className,
      )}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-contain" />
      ) : (
        <IconPhotoOff className="size-5 text-ink/25" />
      )}
    </span>
  );
}

/** Chi tiết sản phẩm cho admin: xem được cả hàng ẩn, hàng đã gỡ */
function DetailDialog({
  id,
  onClose,
  meId,
  onAct,
}: {
  id: string | null;
  onClose: () => void;
  meId?: string;
  onAct: (t: ModerationTarget) => void;
}) {
  const q = useQuery({
    queryKey: [...productsKey, 'detail', id],
    queryFn: () => api<AdminProductDetail>(`${API.market}/admin/products/${id}`),
    enabled: !!id,
  });
  const p = q.data;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-6 text-left leading-snug text-charcoal">
            {p?.name ?? 'Sản phẩm'}
          </DialogTitle>
          <DialogDescription className="text-left">
            {p ? `Đăng ${formatDateTime(p.createdAt)}` : 'Đang tải…'}
          </DialogDescription>
        </DialogHeader>
        {q.isError ? (
          <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
        ) : !p ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {p.images.map((url) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="shrink-0">
                  <Thumb url={url} className="size-24" />
                </a>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <ProductStatusBadge status={p.status} />
              <Link to={`/quan-tri/shop/${p.shop.id}`} className="text-navy hover:underline">
                {p.shop.name}
              </Link>
              <span className="text-muted-foreground">
                {p.ratingCount > 0
                  ? `${formatRating(p.ratingAvg ?? 0)} sao (${p.ratingCount})`
                  : 'Chưa có đánh giá'}
              </span>
              {p.status === 'ACTIVE' && (
                <Link
                  to={`/san-pham/${p.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 text-navy hover:underline"
                >
                  Mở trang sản phẩm <IconExternalLink className="size-4" />
                </Link>
              )}
            </div>
            {p.status === 'REMOVED' && p.removedReason && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
                Lý do gỡ: {p.removedReason}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[24rem]">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="pb-1.5 font-normal">Phân loại</th>
                    <th className="pb-1.5 text-right font-normal">Giá</th>
                    <th className="pb-1.5 text-right font-normal">Tồn</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {p.variants.map((v, i) => (
                    <tr key={i} className={cn('border-t', !v.active && 'text-ink/40 line-through')}>
                      <td className="py-1.5">{v.name || 'Mặc định'}</td>
                      <td className="py-1.5 text-right">{formatMoney(v.price)}</td>
                      <td className="py-1.5 text-right">{v.stock.toLocaleString('vi-VN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {p.specs.length > 0 && (
              <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {p.specs.map((s, i) => (
                  <div key={i} className="flex gap-2">
                    <dt className="shrink-0 text-muted-foreground">{s.label}:</dt>
                    <dd className="min-w-0 text-ink">{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div>
              <div className="mb-1 font-medium text-charcoal">Mô tả</div>
              <p className="max-h-48 overflow-y-auto rounded-lg bg-page p-3 leading-6 break-words whitespace-pre-line text-ink/85">
                {p.description}
              </p>
            </div>
            <div>
              <div className="mb-2 font-medium text-charcoal">Lịch sử kiểm duyệt</div>
              <DecisionHistory kind="products" id={p.id} />
            </div>
            <div className="flex justify-end">
              <Actions row={p} mine={p.shop.ownerId === meId} onAct={onAct} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
