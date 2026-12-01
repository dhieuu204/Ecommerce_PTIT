import { IconStarFilled } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formatSold } from '@/components/catalog/product-card';
import { ShopLogo } from '@/components/console/shop-logo';
import { OfficialBadge } from './official-badge';
import { SectionTitle } from '@/components/home/home-sections';
import { Skeleton } from '@/components/ui/skeleton';
import { API, api } from '@/lib/api';
import type { ShopListPage, ShopSummary } from '@/lib/catalog-types';
import { cn } from '@/lib/utils';

/** Ô một shop: logo, tên, nơi bán, số sản phẩm (có từ khóa thì số sản phẩm phù hợp), sao, số đã bán */
function ShopTile({ shop, searching }: { shop: ShopSummary; searching: boolean }) {
  const count = searching
    ? `${shop.matchedCount} sản phẩm phù hợp`
    : `${shop.productCount} sản phẩm`;
  return (
    <Link
      to={`/shop/${shop.id}`}
      className="group flex h-full min-w-0 items-center gap-3 rounded-2xl bg-card p-3.5 shadow-[0_1px_2px_rgba(15,26,61,0.04)] transition hover:shadow-[0_14px_28px_-18px_rgba(15,26,61,0.35)] focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none"
    >
      <ShopLogo url={shop.logoUrl} className="size-12 rounded-full ring-1 ring-ink/10" />
      <div className="min-w-0 flex-1 text-xs text-ink/55">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-charcoal transition group-hover:text-navy">
            {shop.name}
          </span>
          {shop.official && <OfficialBadge />}
        </div>
        <div className="mt-0.5 truncate">
          {shop.location ? `${shop.location} · ${count}` : count}
        </div>
        <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap">
          {shop.ratingAvg !== null && (
            <>
              <span className="inline-flex items-center gap-1 font-medium text-ink/75">
                <IconStarFilled className="size-3 text-champagne" />
                {shop.ratingAvg.toFixed(1)}
              </span>
              <span aria-hidden className="h-3 w-px bg-ink/15" />
            </>
          )}
          <span>Đã bán {formatSold(shop.soldCount)}</span>
        </div>
      </div>
    </Link>
  );
}

/**
 * Dải các shop đang bán: điện thoại vuốt ngang, màn lớn thành lưới. `q`: chỉ shop liên quan tới từ khóa.
 * Không có shop hoặc lỗi tải thì ẩn cả khối, vì đây là phần phụ của trang.
 */
export function ShopTiles({
  title,
  q,
  limit,
  more,
  shops: chosen,
  className,
}: {
  title: React.ReactNode;
  q?: string;
  limit: number;
  /** Đường dẫn "Xem tất cả" cạnh tiêu đề */
  more?: string;
  /** Shop đã chọn sẵn (khối trang chủ admin tự chọn): không tải danh sách bán chạy */
  shops?: ShopSummary[];
  className?: string;
}) {
  const params = { q: q || undefined, pageSize: limit };
  const shops = useQuery({
    queryKey: ['shops', params],
    queryFn: () => api<ShopListPage>(`${API.market}/shops`, { query: params }),
    staleTime: 60_000,
    enabled: !chosen,
  });
  const items = chosen ?? shops.data?.items ?? [];
  const loading = !chosen && shops.isPending;
  if (items.length === 0 && !loading) return null;
  const cell = 'w-[72%] shrink-0 snap-start sm:w-[40%] lg:w-auto';

  return (
    <section className={className}>
      <SectionTitle title={title} more={more} />
      <div
        className={cn(
          '-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:grid lg:overflow-visible lg:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden',
          limit === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5',
        )}
      >
        {loading
          ? Array.from({ length: limit }, (_, i) => (
              <Skeleton key={i} className={cn('h-[5.25rem] rounded-2xl', cell)} />
            ))
          : items.map((s) => (
              <div key={s.id} className={cell}>
                <ShopTile shop={s} searching={!!q} />
              </div>
            ))}
      </div>
    </section>
  );
}
