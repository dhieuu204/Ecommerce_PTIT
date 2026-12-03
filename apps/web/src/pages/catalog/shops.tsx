import {
  IconBuildingStore,
  IconMapPin,
  IconPhotoOff,
  IconSearch,
  IconStarFilled,
  IconX,
} from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSite, useTitle } from '@/hooks/use-site';
import { Breadcrumb, FacetRow, chipClass } from '@/components/catalog/browse-parts';
import { OfficialBadge } from '@/components/catalog/official-badge';
import { formatSold } from '@/components/catalog/product-card';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { Pager } from '@/components/console/pager';
import { ShopLogo } from '@/components/console/shop-logo';
import { joinedFor } from '@/components/home/home-shops';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounced } from '@/hooks/use-debounced';
import { API, api } from '@/lib/api';
import type { ShopListPage, ShopSort, ShopSummary } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 12;
/** Mỗi thẻ shop kèm bao nhiêu sản phẩm bán chạy */
const TOP_PRODUCTS = 3;
const SORTS: Array<{ value: ShopSort; label: string }> = [
  { value: 'best_selling', label: 'Bán chạy' },
  { value: 'rating', label: 'Đánh giá cao' },
  { value: 'newest', label: 'Mới tham gia' },
];
const CARD = 'rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]';

/** Một ô số liệu trong dải thống kê của thẻ shop */
function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="min-w-0 px-1.5 text-center">
      <div className="flex items-center justify-center gap-1 truncate text-sm font-bold text-charcoal tabular-nums">
        {value}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-ink/50">{label}</div>
    </div>
  );
}

/** Thẻ một shop: logo, tên, nhãn, nơi bán, số liệu, vài sản phẩm bán chạy, nút xem shop */
function ShopDirectoryCard({ shop, searching }: { shop: ShopSummary; searching: boolean }) {
  const rated = shop.ratingAvg !== null && shop.ratingCount > 0;
  const joined = joinedFor(shop.joinedAt);
  return (
    <article className={cn(CARD, 'flex flex-col p-4 md:p-5')}>
      <div className="flex min-w-0 items-center gap-3">
        <ShopLogo url={shop.logoUrl} className="size-14 rounded-full ring-1 ring-ink/10" />
        <div className="min-w-0 flex-1">
          <Link
            to={`/shop/${shop.id}`}
            className="flex min-w-0 items-center gap-1.5 text-base font-bold text-charcoal transition hover:text-navy"
          >
            <span className="truncate">{shop.name}</span>
            {shop.official && <OfficialBadge />}
          </Link>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-ink/55">
            {shop.location && (
              <span className="inline-flex items-center gap-0.5">
                <IconMapPin className="size-3.5" />
                {shop.location}
              </span>
            )}
            <span>{joined === 'Mới tham gia' ? joined : `Tham gia ${joined}`}</span>
            {searching && (
              <span className="font-medium text-navy">{shop.matchedCount} sản phẩm phù hợp</span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-4 divide-x divide-ink/[0.07] rounded-xl bg-page py-2.5">
        <Stat
          value={
            rated ? (
              <>
                <IconStarFilled className="size-3.5 text-champagne" />
                {shop.ratingAvg!.toFixed(1)}
              </>
            ) : (
              '—'
            )
          }
          label={rated ? `${formatSold(shop.ratingCount)} đánh giá` : 'Chưa có'}
        />
        <Stat value={formatSold(shop.productCount)} label="Sản phẩm" />
        <Stat value={formatSold(shop.soldCount)} label="Đã bán" />
        <Stat value={formatSold(shop.followerCount)} label="Theo dõi" />
      </div>

      {shop.topProducts.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {shop.topProducts.map((p) => (
            <Link
              key={p.id}
              to={`/san-pham/${p.id}`}
              title={p.name}
              className="group min-w-0 rounded-xl p-1.5 ring-1 ring-ink/[0.06] transition hover:ring-navy/30 focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none"
            >
              <span className="flex aspect-square items-center justify-center overflow-hidden rounded-lg">
                {p.image ? (
                  <img
                    src={p.image}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="size-[88%] object-contain transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <IconPhotoOff className="size-6 text-ink/30" />
                )}
              </span>
              <span className="mt-1 block truncate text-xs font-bold text-navy tabular-nums">
                {formatMoney(p.minPrice)}
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* mt-auto: thẻ trong cùng hàng cao bằng nhau thì nút luôn nằm đáy */}
      <div className="mt-auto pt-4">
        <Link
          to={`/shop/${shop.id}`}
          className="flex h-10 items-center justify-center rounded-lg border border-navy text-sm font-semibold text-navy transition hover:bg-champagne-50 focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none"
        >
          Xem shop
        </Link>
      </div>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className={cn(CARD, 'p-4 md:p-5')}>
      <div className="flex items-center gap-3">
        <Skeleton className="size-14 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <Skeleton className="mt-4 h-14 rounded-xl" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-4 h-10 rounded-lg" />
    </div>
  );
}

/**
 * Trang "Gian hàng trên HK Shop" (/gian-hang): mọi shop đang bán, tìm theo tên shop hoặc sản phẩm, lọc nơi
 * bán và nhãn "Chính hãng" (kèm số đếm), sắp xếp bán chạy / đánh giá cao / mới tham gia. Bộ lọc nằm trên
 * đường dẫn để bấm quay lại hay gửi link vẫn đúng.
 */
export function ShopsDirectoryPage() {
  useTitle('Gian hàng');
  const { brand } = useSite();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const location = params.get('location') ?? undefined;
  const official = params.get('official') === 'true';
  const rawSort = params.get('sort');
  const sort: ShopSort = SORTS.some((s) => s.value === rawSort)
    ? (rawSort as ShopSort)
    : 'best_selling';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const update = (patch: Record<string, string | undefined>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );

  // Gõ xong mới đưa từ khóa lên đường dẫn
  const [search, setSearch] = useState(q);
  const debounced = useDebounced(search.trim());
  useEffect(() => {
    if (debounced !== q) update({ q: debounced || undefined });
  }, [debounced]);
  // Bấm quay lại làm đổi từ khóa trên đường dẫn thì ô tìm hiện theo
  useEffect(() => {
    if (q !== debounced) setSearch(q);
  }, [q]);

  const query = {
    q: q || undefined,
    location,
    official: official ? 'true' : undefined,
    sort: sort === 'best_selling' ? undefined : sort,
    page,
    pageSize: PAGE_SIZE,
    products: TOP_PRODUCTS,
  };
  const shops = useQuery({
    queryKey: ['shops', query],
    queryFn: () => api<ShopListPage>(`${API.market}/shops`, { query }),
    placeholderData: keepPreviousData,
  });
  const data = shops.data;
  const filtered = !!q || !!location || official;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <Breadcrumb items={[{ label: 'Gian hàng' }]} />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-xl font-bold tracking-tight text-charcoal md:text-2xl">
          Gian hàng trên {brand.name}
        </h1>
        {data && (
          <span className="text-sm text-ink/55" aria-live="polite">
            <b className="font-semibold text-charcoal">{data.total.toLocaleString('vi-VN')}</b>{' '}
            {filtered ? 'shop phù hợp' : 'shop đang bán'}
          </span>
        )}
      </div>

      <div className={cn(CARD, 'mt-4 divide-y divide-ink/[0.06] px-4')}>
        <div className="py-3">
          <div className="relative md:max-w-md">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/45" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên shop hoặc sản phẩm shop bán…"
              aria-label="Tìm shop"
              maxLength={100}
              className="h-10 rounded-lg bg-white pr-9 pl-9"
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-ink/45 hover:text-ink"
              >
                <IconX className="size-4" />
              </button>
            )}
          </div>
        </div>
        <FacetRow label="Sắp xếp">
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={s.value === sort}
              className={chipClass(s.value === sort, 'sm')}
              onClick={() => update({ sort: s.value === 'best_selling' ? undefined : s.value })}
            >
              {s.label}
            </button>
          ))}
        </FacetRow>
        <FacetRow label="Lọc">
          <button
            type="button"
            aria-pressed={!location}
            className={chipClass(!location, 'sm')}
            onClick={() => update({ location: undefined })}
          >
            Mọi nơi bán
          </button>
          {data?.facets.locations.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={l.value === location}
              className={chipClass(l.value === location, 'sm')}
              onClick={() => update({ location: l.value === location ? undefined : l.value })}
            >
              {l.label}
              <span className="text-xs font-normal text-ink/45">{l.count}</span>
            </button>
          ))}
          {(data?.facets.official || official) && (
            <button
              type="button"
              aria-pressed={official}
              className={chipClass(official, 'sm')}
              onClick={() => update({ official: official ? undefined : 'true' })}
            >
              Shop chính hãng
              <span className="text-xs font-normal text-ink/45">{data?.facets.official ?? 0}</span>
            </button>
          )}
        </FacetRow>
      </div>

      <div className="mt-4">
        {shops.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : shops.isError ? (
          <div className={CARD}>
            <LoadError message={shops.error.message} onRetry={() => void shops.refetch()} />
          </div>
        ) : data!.items.length === 0 ? (
          <div className={CARD}>
            <EmptyState
              icon={IconBuildingStore}
              title={filtered ? 'Không có shop phù hợp' : 'Chưa có shop nào đang bán'}
              text={filtered ? 'Bạn thử từ khóa khác hoặc bỏ bớt bộ lọc.' : undefined}
              action={
                filtered && (
                  <Button
                    variant="outline"
                    className="rounded-lg px-5"
                    onClick={() => {
                      setSearch('');
                      update({ q: undefined, location: undefined, official: undefined });
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            <div
              className={cn(
                'grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3',
                shops.isPlaceholderData && 'pointer-events-none opacity-60',
              )}
            >
              {data!.items.map((s) => (
                <ShopDirectoryCard key={s.id} shop={s} searching={!!q} />
              ))}
            </div>
            <Pager
              className="mt-8"
              page={data!.page}
              pageSize={data!.pageSize}
              total={data!.total}
              onChange={(p) => {
                update({ page: p > 1 ? String(p) : undefined });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
