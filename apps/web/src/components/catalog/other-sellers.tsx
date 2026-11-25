import { IconChevronRight, IconMapPin, IconStarFilled } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formatSold } from '@/components/catalog/product-card';
import { ShopLogo } from '@/components/console/shop-logo';
import { OfficialBadge } from './official-badge';
import { API, api } from '@/lib/api';
import type { SellerListing } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const TAG = 'inline-flex shrink-0 items-center rounded-lg px-1.5 py-0.5 text-[11px] font-semibold';

/**
 * Một dòng so giá: shop, nơi bán, sao, đã bán, giá thấp nhất của phân loại còn hàng. Điện thoại: giá xuống dưới
 * tên shop cho đủ chỗ. Dòng đang xem được tô nền và không bấm được.
 */
function SellerRow({ row }: { row: SellerListing }) {
  const body = (
    <>
      <ShopLogo url={row.shop.logoUrl} className="size-10 rounded-full ring-1 ring-ink/10" />
      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-charcoal">{row.shop.name}</span>
            {row.shop.official && <OfficialBadge />}
            {row.current && <span className={cn(TAG, 'bg-ink/10 text-charcoal')}>Đang xem</span>}
            {row.used && <span className={cn(TAG, 'bg-mist text-ink/70')}>Hàng cũ</span>}
            {row.bestPrice && <span className={cn(TAG, 'bg-navy text-white')}>Giá thấp nhất</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink/55">
            {row.shop.location && (
              <span className="inline-flex items-center gap-0.5">
                <IconMapPin className="size-3" />
                {row.shop.location}
              </span>
            )}
            {row.ratingAvg !== null && (
              <span className="inline-flex items-center gap-1 font-medium text-ink/75">
                <IconStarFilled className="size-3 text-champagne" />
                {row.ratingAvg.toFixed(1)}
              </span>
            )}
            <span>Đã bán {formatSold(row.soldCount)}</span>
          </div>
        </div>
        <div className="mt-1 shrink-0 text-sm font-bold text-navy tabular-nums sm:mt-0 sm:text-right sm:text-base">
          {row.maxPrice > row.minPrice && (
            <span className="mr-1 text-xs font-medium text-ink/50">Từ</span>
          )}
          {formatMoney(row.minPrice)}
        </div>
      </div>
    </>
  );
  const rowClass = 'flex items-center gap-3 rounded-xl px-3 py-3';
  if (row.current) return <div className={cn(rowClass, 'bg-champagne-50')}>{body}</div>;
  return (
    <Link
      to={`/san-pham/${row.id}`}
      title={row.name}
      className={cn(
        rowClass,
        'group transition hover:bg-page focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none',
      )}
    >
      {body}
      <IconChevronRight className="size-4 shrink-0 text-ink/35 transition group-hover:text-navy" />
    </Link>
  );
}

/**
 * Bảng so giá ở trang sản phẩm: các shop cùng bán món này, hàng mới trước hàng cũ, rẻ trước.
 * Không có shop khác hoặc lỗi tải thì ẩn cả khối.
 */
export function OtherSellers({ productId, className }: { productId: string; className?: string }) {
  const sellers = useQuery({
    queryKey: ['product-sellers', productId],
    queryFn: () => api<SellerListing[]>(`${API.market}/products/${productId}/sellers`),
    staleTime: 60_000,
  });
  const rows = sellers.data ?? [];
  if (rows.length < 2) return null;

  return (
    <section className={className} aria-label="So giá giữa các shop">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-3 text-base font-bold tracking-tight text-charcoal md:text-lg">
          <span aria-hidden className="h-[3px] w-5 shrink-0 rounded-full bg-navy" />
          So giá giữa các shop
        </h2>
        <span className="text-xs text-ink/55">
          {rows.length} shop đang bán, giá tính theo phân loại còn hàng
        </span>
      </div>
      <div className="mt-3 space-y-1">
        {rows.map((r) => (
          <SellerRow key={r.id} row={r} />
        ))}
      </div>
    </section>
  );
}
