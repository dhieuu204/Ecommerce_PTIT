import { Link } from 'react-router';
import { useProductSearch } from '@/components/catalog/browse-query';
import { ShopTiles } from '@/components/catalog/shop-tiles';
import { LoadError } from '@/components/console/empty-state';
import { RichText } from '@/components/rich-text';
import { findCategoryById, useCategories } from '@/hooks/use-catalog';
import type { PublicSection } from '@/lib/section-types';
import { cn } from '@/lib/utils';
import { FlashSaleSection } from './home-flash-sale';
import { HomeHero } from './home-hero';
import { HomePromos } from './home-promos';
import { CategoryShowcase, ProductRow, PromoProducts, SectionTitle } from './home-sections';
import { FeaturedShops } from './home-shops';
import { ProductSpotlight } from './home-spotlight';

const FRAME = 'mx-auto max-w-7xl px-4 pt-8 md:pt-10';

/** Hàng sản phẩm theo danh mục và cách sắp xếp; không có hàng thì ẩn hẳn */
function AutoProducts({ section: s }: { section: PublicSection }) {
  const { categoryId, sort = 'best_selling', rows = 1 } = s.config;
  const category = findCategoryById(useCategories().data, categoryId);
  const q = useProductSearch({ categoryId: categoryId ?? undefined, sort, pageSize: rows * 5 });
  if (q.data && q.data.items.length === 0) return null;
  const more = category ? `/danh-muc/${category.slug}?sort=${sort}` : `/tim-kiem?sort=${sort}`;
  return (
    <section className={FRAME}>
      <SectionTitle title={s.title ?? ''} more={more} />
      {q.isError ? (
        <div className="rounded-2xl bg-card">
          <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
        </div>
      ) : (
        <ProductRow
          items={q.data?.items ?? []}
          loading={q.isPending}
          variant={rows === 2 ? 'compact' : undefined}
          rows={rows}
        />
      )}
    </section>
  );
}

function ProductsBlock({ section: s }: { section: PublicSection }) {
  if (!s.config.productIds?.length) return <AutoProducts section={s} />;
  if (!s.products?.length) return null;
  const rows = s.config.rows ?? 1;
  return (
    <section className={FRAME}>
      <SectionTitle title={s.title ?? ''} />
      <ProductRow
        items={s.products.slice(0, rows * 5)}
        loading={false}
        variant={rows === 2 ? 'compact' : undefined}
        rows={rows}
      />
    </section>
  );
}

/** Số cột theo số ảnh (Tailwind cần tên lớp viết sẵn) */
const IMAGE_COLS: Record<number, string> = {
  1: '',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
};

export function ImagesBlock({
  section: s,
  className = FRAME,
}: {
  section: PublicSection;
  className?: string;
}) {
  const images = s.config.images ?? [];
  if (images.length === 0) return null;
  return (
    <section className={className}>
      {s.title && <SectionTitle title={s.title} />}
      <div className={cn('grid gap-3 md:gap-4', IMAGE_COLS[images.length])}>
        {images.map((img) => (
          <Link
            key={img.imageUrl}
            to={img.link}
            className="group overflow-hidden rounded-3xl bg-ivory-200 outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          >
            <img
              src={img.imageUrl}
              alt={img.alt}
              loading="lazy"
              decoding="async"
              className={cn(
                'w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]',
                images.length === 1 ? 'aspect-[16/5]' : 'aspect-[23/10]',
              )}
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Một khối trang chủ theo cấu hình admin đặt (ADM-04) */
export function HomeBlock({ section: s }: { section: PublicSection }) {
  const categories = useCategories();
  switch (s.type) {
    case 'HERO':
      return <HomeHero />;
    case 'VOUCHERS':
      return <HomePromos title={s.title} />;
    case 'CATEGORIES':
      return (
        <CategoryShowcase
          title={s.title}
          tree={categories.data ?? []}
          loading={categories.isPending}
        />
      );
    case 'SHOPS':
      return (
        <ShopTiles
          title={s.title ?? ''}
          more="/gian-hang"
          limit={s.config.limit ?? 10}
          shops={s.config.shopIds?.length ? (s.shops ?? []) : undefined}
          className={FRAME}
        />
      );
    case 'FEATURED_SHOPS':
      return <FeaturedShops title={s.title} />;
    case 'FLASH_SALE':
      return <FlashSaleSection />;
    case 'SPOTLIGHT':
      return <ProductSpotlight productId={s.config.productId ?? null} />;
    case 'PRODUCTS':
      return <ProductsBlock section={s} />;
    case 'PROMO_PRODUCTS':
      return <PromoProducts section={s} />;
    case 'IMAGES':
      return <ImagesBlock section={s} />;
    case 'TEXT':
      return (
        <section className={FRAME}>
          {s.title && <SectionTitle title={s.title} />}
          <div className="rounded-2xl bg-card p-5 md:p-7">
            <RichText text={s.config.content ?? ''} />
          </div>
        </section>
      );
    default:
      // Loại khối mới mà bản web đang mở chưa biết (máy chủ vừa cập nhật): bỏ qua
      return null;
  }
}
