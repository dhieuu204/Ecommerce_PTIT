import { IconFolderSearch, IconLayoutGrid } from '@tabler/icons-react';
import { Link, useParams } from 'react-router';
import { useTitle } from '@/hooks/use-site';
import {
  useBrowseState,
  useCategoryFilters,
  useProductSearch,
} from '@/components/catalog/browse-query';
import {
  Breadcrumb,
  CatalogBrowse,
  CategoryFilterRows,
  SIDEBAR_GRID,
  ChipRow,
  NoProducts,
  NotFoundBlock,
  ProductResults,
  chipClass,
} from '@/components/catalog/browse-parts';
import { Skeleton } from '@/components/ui/skeleton';
import { findCategory, useCategories } from '@/hooks/use-catalog';
import { readBrands } from '@/lib/brand-filter';
import type { ProductSort } from '@/lib/catalog-types';
import { readSpecSelection, writeSpecSelection } from '@/lib/specs';

const SORTS: ProductSort[] = ['newest', 'best_selling', 'rating', 'price_asc', 'price_desc'];

function CategorySkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <Skeleton className="my-3.5 h-5 w-48" />
      <Skeleton className="h-8 w-56" />
      <Skeleton className="mt-4 h-10 w-full rounded-lg" />
      <Skeleton className="mt-4 h-28 w-full rounded-2xl" />
    </div>
  );
}

/** Trang danh mục /danh-muc/:slug (CAT-04): cấp 1 gồm hàng của mọi danh mục con */
export function CategoryPage() {
  const { slug = '' } = useParams();
  const categories = useCategories();
  const browse = useBrowseState('newest');
  const { state } = browse;
  const found = findCategory(categories.data, slug);
  const current = found ? (found.child ?? found.parent) : null;
  useTitle(current?.name);

  // Hãng và thông số (CAT-05, CAT-06) nằm trên đường dẫn như các bộ lọc khác
  const brand = browse.params.get('brand') ?? undefined;
  const selection = readSpecSelection(browse.params.get('specs'));
  const specs = writeSpecSelection(selection);
  const filterParams = {
    categoryId: current?.id,
    brand,
    specs,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    minRating: state.minRating,
  };
  const products = useProductSearch(
    { ...filterParams, sort: state.sort, page: state.page },
    !!current,
  );
  const filters = useCategoryFilters(filterParams);
  const filtered = browse.hasPriceFilter || browse.hasRatingFilter || !!brand || !!specs;

  if (categories.isPending) return <CategorySkeleton />;
  if (!found || !current) {
    return (
      <NotFoundBlock
        icon={IconFolderSearch}
        title="Không tìm thấy danh mục"
        text="Danh mục này không có hoặc đã được ẩn. Bạn thử chọn danh mục khác trên thanh danh mục nhé."
      />
    );
  }

  const { parent, child } = found;
  const clearFilters = () =>
    browse.update({
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      brand: undefined,
      specs: undefined,
    });
  const chips = parent.children ?? [];
  // Giữ sắp xếp và lọc giá khi chuyển qua lại giữa các danh mục con; hãng và thông số mỗi danh mục một khác
  const keep = new URLSearchParams(browse.params);
  for (const k of ['page', 'brand', 'specs']) keep.delete(k);
  const suffix = keep.size ? `?${keep}` : '';

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <Breadcrumb
        items={
          child
            ? [{ label: parent.name, to: `/danh-muc/${parent.slug}` }, { label: child.name }]
            : [{ label: parent.name }]
        }
      />

      <h1 className="text-xl font-bold tracking-tight text-charcoal md:text-2xl">{current.name}</h1>

      {chips.length > 0 && (
        <ChipRow className="mt-4">
          <Link
            to={`/danh-muc/${parent.slug}${suffix}`}
            aria-current={!child ? 'page' : undefined}
            className={chipClass(!child)}
          >
            <IconLayoutGrid className="size-4 [stroke-width:1.75]" />
            Tất cả
          </Link>
          {chips.map((c) => (
            <Link
              key={c.id}
              to={`/danh-muc/${c.slug}${suffix}`}
              aria-current={c.id === child?.id ? 'page' : undefined}
              className={chipClass(c.id === child?.id)}
            >
              {c.name}
            </Link>
          ))}
        </ChipRow>
      )}

      <CatalogBrowse
        className="mt-4"
        sort={state.sort}
        sorts={SORTS}
        onSort={browse.setSort}
        minPrice={state.minPrice}
        maxPrice={state.maxPrice}
        onPrice={browse.setPrice}
        priceRanges={current.priceRanges}
        minRating={state.minRating}
        onRating={browse.setRating}
        total={products.data?.total}
        extraActive={
          readBrands(brand).length + Object.values(selection).reduce((n, v) => n + v.length, 0)
        }
        onClearAll={clearFilters}
        results={
          <ProductResults
            query={products}
            onPage={browse.setPage}
            gridClassName={SIDEBAR_GRID}
            skeletonCount={8}
            empty={
              <NoProducts
                filtered={filtered}
                onClear={clearFilters}
                text={
                  filtered
                    ? 'Không có sản phẩm nào hợp bộ lọc này. Bạn thử bỏ bớt bộ lọc nhé.'
                    : `Chưa có sản phẩm nào trong danh mục ${current.name}. Bạn quay lại sau nhé.`
                }
              />
            }
          />
        }
      >
        <CategoryFilterRows
          key={current.id}
          filters={filters.data}
          brand={brand}
          specs={selection}
          onBrand={(slug) => browse.update({ brand: slug })}
          onSpecs={(next) => browse.update({ specs: writeSpecSelection(next) })}
        />
      </CatalogBrowse>
    </div>
  );
}
