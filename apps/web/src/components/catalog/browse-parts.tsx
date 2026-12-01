import type { UseQueryResult } from '@tanstack/react-query';
import {
  IconArrowsSort,
  IconChevronDown,
  IconChevronRight,
  IconHome,
  IconPackages,
  IconSearchOff,
  IconStarFilled,
  IconX,
} from '@tabler/icons-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Page } from '@san/shared';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { Pager } from '@/components/console/pager';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  CategoryFilters,
  FacetValue,
  PriceRange,
  ProductCardData,
  ProductSort,
} from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { DEFAULT_PRICE_RANGES, priceRangeLabel } from '@/lib/price-range';
import { toggleSpec, type SpecSelection } from '@/lib/specs';
import { cn } from '@/lib/utils';
import { SORT_LABELS } from './browse-query';
import { ProductCard, ProductCardSkeleton, ProductGrid } from './product-card';

// ----- Đường dẫn vị trí (breadcrumb) -----

export interface Crumb {
  label: string;
  to?: string;
}

/** "Trang chủ › Điện thoại › iPhone": mục cuối là trang đang xem (không bấm được) */
export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Vị trí trang" className={cn('py-3.5 text-[13px]', className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink/55">
        <li className="flex">
          <Link to="/" className="inline-flex items-center gap-1 transition hover:text-navy">
            <IconHome className="size-4 [stroke-width:1.75]" />
            Trang chủ
          </Link>
        </li>
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex items-center gap-1.5">
            <IconChevronRight className="size-3.5 text-ink/30" aria-hidden />
            {c.to && i < items.length - 1 ? (
              <Link to={c.to} className="transition hover:text-navy">
                {c.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-medium text-charcoal">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ----- Chip lọc -----

export function chipClass(active: boolean, size: 'md' | 'sm' = 'md') {
  return cn(
    'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-1',
    size === 'md' ? 'h-10 px-4 text-sm' : 'h-8 px-3 text-[13px]',
    active
      ? 'border-navy bg-champagne-50 text-navy'
      : 'border-ink/15 bg-card text-ink/75 hover:border-navy/40 hover:text-navy',
  );
}

/** Hàng chip cuộn ngang trên điện thoại, xuống dòng trên màn lớn */
export function ChipRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        '-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {children}
    </div>
  );
}

// ----- Bộ lọc giá -----

/** Ô nhập tiền: chỉ nhận chữ số, hiện dấu chấm ngăn nghìn (1.000.000) */
function MoneyInput({
  value,
  onChange,
  placeholder,
  label,
  invalid,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder: string;
  label: string;
  invalid?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink/60">{label}</span>
      <span
        className={cn(
          'flex h-10 items-center rounded-lg border bg-card px-3 text-sm focus-within:border-navy/50',
          invalid ? 'border-destructive' : 'border-input',
        )}
      >
        <input
          inputMode="numeric"
          aria-invalid={invalid || undefined}
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-ink/35"
          placeholder={placeholder}
          value={value === undefined ? '' : value.toLocaleString('vi-VN')}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
            onChange(digits ? Number(digits) : undefined);
          }}
        />
        <span className="text-ink/45">đ</span>
      </span>
    </label>
  );
}

function CustomPrice({
  minPrice,
  maxPrice,
  active,
  onApply,
}: {
  minPrice?: number;
  maxPrice?: number;
  active: boolean;
  onApply: (min?: number, max?: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [min, setMin] = useState<number | undefined>(minPrice);
  const [max, setMax] = useState<number | undefined>(maxPrice);
  const [error, setError] = useState<string | null>(null);

  const label = active
    ? `${minPrice !== undefined ? formatMoney(minPrice) : '0đ'} – ${maxPrice !== undefined ? formatMoney(maxPrice) : 'trở lên'}`
    : 'Khoảng giá khác';

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setMin(minPrice);
          setMax(maxPrice);
          setError(null);
        }
      }}
    >
      <Popover.Trigger className={chipClass(active, 'sm')}>
        {label}
        <IconChevronDown className="size-3.5 opacity-70 [stroke-width:2]" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={16}
          className="z-50 w-[min(20rem,calc(100vw-2rem))] rounded-xl bg-card p-4 shadow-[0_20px_50px_-24px_rgba(15,26,61,0.35)] ring-1 ring-ink/[0.06] data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (min !== undefined && max !== undefined && min > max) {
                setError('Giá “từ” phải nhỏ hơn hoặc bằng giá “đến”.');
                return;
              }
              onApply(min, max);
              setOpen(false);
            }}
          >
            <div className="text-sm font-bold text-charcoal">Chọn khoảng giá</div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <MoneyInput
                label="Từ"
                placeholder="0"
                value={min}
                onChange={setMin}
                invalid={!!error}
              />
              <MoneyInput
                label="Đến"
                placeholder="Không giới hạn"
                value={max}
                onChange={setMax}
                invalid={!!error}
              />
            </div>
            {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMin(undefined);
                  setMax(undefined);
                  setError(null);
                }}
              >
                Nhập lại
              </Button>
              <Button type="submit" size="sm" className="rounded-lg px-5">
                Áp dụng
              </Button>
            </div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ----- Thanh công cụ: sắp xếp + mức giá -----

const FILTER_LABEL = 'hidden w-24 shrink-0 text-[13px] leading-snug text-ink/55 md:block';
const FILTER_ROW =
  '-mx-4 flex flex-1 items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden';

export function CatalogToolbar({
  sort,
  sorts,
  onSort,
  minPrice,
  maxPrice,
  onPrice,
  priceRanges,
  minRating,
  onRating,
  total,
  className,
  children,
}: {
  /** Các hàng lọc thêm (trang tìm kiếm: hãng, nơi bán, tình trạng) */
  children?: React.ReactNode;
  sort: ProductSort;
  /** Các cách sắp xếp cho chọn (trang tìm kiếm có thêm "Liên quan") */
  sorts: ProductSort[];
  onSort: (s: ProductSort) => void;
  minPrice?: number;
  maxPrice?: number;
  onPrice: (min?: number, max?: number) => void;
  /** Mức giá lọc nhanh admin đặt cho danh mục (CAT-06); trống thì dùng mức chung */
  priceRanges?: PriceRange[];
  /** P6: lọc theo sao (có onRating mới hiện hàng "Đánh giá") */
  minRating?: number;
  onRating?: (min?: number) => void;
  /** Số kết quả; undefined khi đang tải lần đầu */
  total?: number;
  className?: string;
}) {
  const hasPrice = minPrice !== undefined || maxPrice !== undefined;
  const ranges = priceRanges?.length ? priceRanges : DEFAULT_PRICE_RANGES;
  const presetIndex = hasPrice
    ? ranges.findIndex((p) => p.min === minPrice && p.max === maxPrice)
    : -1;
  const customActive = hasPrice && presetIndex < 0;

  return (
    <div
      className={cn(
        'rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)] divide-y divide-ink/[0.06] px-4',
        className,
      )}
    >
      <div className="flex items-center gap-3 py-3">
        <span className={FILTER_LABEL}>Sắp xếp</span>
        <div className="hidden flex-wrap gap-2 md:flex" role="radiogroup" aria-label="Sắp xếp">
          {sorts.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === sort}
              onClick={() => onSort(s)}
              className={chipClass(s === sort, 'sm')}
            >
              {SORT_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="md:hidden">
          <Select value={sort} onValueChange={(v) => onSort(v as ProductSort)}>
            <SelectTrigger size="sm" className="h-9 rounded-lg pl-3" aria-label="Sắp xếp">
              <IconArrowsSort className="size-3.5 text-navy [stroke-width:2]" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sorts.map((s) => (
                <SelectItem key={s} value={s}>
                  {SORT_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="ml-auto shrink-0 text-[13px] text-ink/55" aria-live="polite">
          {total !== undefined && (
            <>
              <b className="font-semibold text-charcoal">{total.toLocaleString('vi-VN')}</b> sản
              phẩm
            </>
          )}
        </span>
      </div>

      <div className="flex items-center gap-3 py-3">
        <span className={FILTER_LABEL}>Mức giá</span>
        <div className={FILTER_ROW}>
          <button type="button" className={chipClass(!hasPrice, 'sm')} onClick={() => onPrice()}>
            Tất cả
          </button>
          {ranges.map((p, i) => (
            <button
              key={`${p.min ?? ''}-${p.max ?? ''}`}
              type="button"
              aria-pressed={i === presetIndex}
              className={chipClass(i === presetIndex, 'sm')}
              onClick={() => onPrice(p.min, p.max)}
            >
              {priceRangeLabel(p)}
            </button>
          ))}
          <CustomPrice
            minPrice={minPrice}
            maxPrice={maxPrice}
            active={customActive}
            onApply={onPrice}
          />
          {hasPrice && (
            <button
              type="button"
              onClick={() => onPrice()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-navy transition hover:text-navy-900"
            >
              <IconX className="size-3.5 [stroke-width:2]" />
              Bỏ lọc giá
            </button>
          )}
        </div>
      </div>

      {onRating && <RatingFilterRow value={minRating} onChange={onRating} />}
      {children}
    </div>
  );
}

/** Một hàng lọc trong thanh công cụ: nhãn bên trái, các chip bên phải */
export function FacetRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3" role="group" aria-label={label}>
      <span className={FILTER_LABEL}>{label}</span>
      <div className={FILTER_ROW}>
        {/* Điện thoại không có cột nhãn: tên bộ lọc đứng đầu hàng chip */}
        <span className="shrink-0 text-[13px] text-ink/55 md:hidden">{label}</span>
        {children}
      </div>
    </div>
  );
}

/** Các chip của một hàng lọc, kèm số sản phẩm; `active` là các giá trị đang chọn */
export function FacetChips({
  values,
  active,
  onPick,
}: {
  values: FacetValue[];
  active: string[];
  onPick: (value: string) => void;
}) {
  return values.map((v) => {
    const on = active.includes(v.value);
    return (
      <button
        key={v.value}
        type="button"
        aria-pressed={on}
        className={chipClass(on, 'sm')}
        onClick={() => onPick(v.value)}
      >
        {v.label}
        <span className="text-xs font-normal text-ink/45">{v.count}</span>
      </button>
    );
  });
}

/** Số hàng lọc thông số hiện sẵn; nhiều hơn thì bấm "Thêm bộ lọc" */
const SPEC_ROWS_SHOWN = 3;

/** Hàng lọc hãng và thông số ở trang danh mục (CAT-05, CAT-06) */
export function CategoryFilterRows({
  filters,
  brand,
  specs,
  onBrand,
  onSpecs,
}: {
  filters: CategoryFilters | undefined;
  brand?: string;
  specs: SpecSelection;
  onBrand: (slug?: string) => void;
  onSpecs: (next: SpecSelection) => void;
}) {
  const [all, setAll] = useState(false);
  if (!filters) return null;
  // Hàng đang lọc luôn hiện
  const shown = filters.specs.filter((s, i) => all || i < SPEC_ROWS_SHOWN || specs[s.key]?.length);
  const more = filters.specs.length - shown.length;
  return (
    <>
      {(filters.brands.length > 1 || !!brand) && (
        <FacetRow label="Hãng">
          <FacetChips
            values={filters.brands}
            active={brand ? [brand] : []}
            onPick={(slug) => onBrand(slug === brand ? undefined : slug)}
          />
        </FacetRow>
      )}
      {shown.map((s) => (
        <FacetRow key={s.key} label={s.label}>
          <FacetChips
            values={s.values}
            active={specs[s.key] ?? []}
            onPick={(value) => onSpecs(toggleSpec(specs, s.key, value))}
          />
        </FacetRow>
      ))}
      {(more > 0 || all) && filters.specs.length > SPEC_ROWS_SHOWN && (
        <div className="py-2">
          <button
            type="button"
            onClick={() => setAll(!all)}
            aria-expanded={all}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-navy transition hover:text-navy-900"
          >
            {all ? 'Thu gọn bộ lọc' : `Thêm ${more} bộ lọc`}
            <IconChevronDown
              className={cn('size-3.5 transition-transform [stroke-width:2]', all && 'rotate-180')}
            />
          </button>
        </div>
      )}
    </>
  );
}

const RATING_PRESETS = [
  { value: 5, label: '5 sao' },
  { value: 4, label: 'Từ 4 sao' },
  { value: 3, label: 'Từ 3 sao' },
];

/** Hàng lọc theo sao trung bình (P6, SRC-01) */
function RatingFilterRow({
  value,
  onChange,
}: {
  value?: number;
  onChange: (min?: number) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className={FILTER_LABEL}>Đánh giá</span>
      <div className={FILTER_ROW}>
        <button
          type="button"
          className={chipClass(value === undefined, 'sm')}
          onClick={() => onChange()}
        >
          Mọi đánh giá
        </button>
        {RATING_PRESETS.map((r) => (
          <button
            key={r.value}
            type="button"
            aria-pressed={value === r.value}
            className={chipClass(value === r.value, 'sm')}
            onClick={() => onChange(value === r.value ? undefined : r.value)}
          >
            <IconStarFilled className="size-3.5 text-champagne" />
            {r.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ----- Kết quả: lưới thẻ + chờ tải + trống + lỗi + phân trang -----

export function ProductResults({
  query,
  onPage,
  empty,
  skeletonCount = 10,
  gridClassName,
}: {
  query: UseQueryResult<Page<ProductCardData>>;
  onPage: (page: number) => void;
  /** Ô trống khi không có kết quả */
  empty: React.ReactNode;
  skeletonCount?: number;
  /** Đổi số cột lưới (ví dụ trang shop có cột danh mục bên trái nên chỉ 4 cột) */
  gridClassName?: string;
}) {
  const { data, isPending, isError, error, refetch, isPlaceholderData } = query;

  if (isPending) {
    return (
      <ProductGrid className={gridClassName}>
        {Array.from({ length: skeletonCount }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </ProductGrid>
    );
  }
  if (isError) {
    return (
      <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        <LoadError message={error.message} onRetry={() => void refetch()} />
      </div>
    );
  }
  if (data.items.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">{empty}</div>
    );
  }
  return (
    <div>
      <ProductGrid
        className={cn(
          'transition-opacity',
          isPlaceholderData && 'pointer-events-none opacity-60',
          gridClassName,
        )}
      >
        {data.items.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </ProductGrid>
      <Pager
        className="mt-8"
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        onChange={onPage}
      />
    </div>
  );
}

/** Ô trống mặc định của danh sách hàng đã lọc */
export function NoProducts({
  filtered,
  onClear,
  title,
  text,
}: {
  filtered: boolean;
  onClear: () => void;
  title?: string;
  text?: string;
}) {
  return (
    <EmptyState
      icon={filtered ? IconSearchOff : IconPackages}
      title={title ?? (filtered ? 'Không có sản phẩm hợp bộ lọc' : 'Chưa có sản phẩm')}
      text={
        text ??
        (filtered
          ? 'Thử bỏ bớt điều kiện lọc giá hoặc chọn danh mục khác.'
          : 'Các shop chưa đăng sản phẩm nào ở đây. Bạn quay lại sau nhé.')
      }
      action={
        filtered && (
          <Button variant="outline" className="rounded-lg px-5" onClick={onClear}>
            Xóa bộ lọc
          </Button>
        )
      }
    />
  );
}

/** Khối "không tìm thấy" trong trang (danh mục/shop không có) */
export function NotFoundBlock({
  title,
  text,
  icon = IconSearchOff,
}: {
  title: string;
  text: string;
  icon?: typeof IconSearchOff;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        <EmptyState
          icon={icon}
          title={title}
          text={text}
          className="py-20"
          action={
            <Button asChild className="rounded-lg px-6">
              <Link to="/">Về trang chủ</Link>
            </Button>
          }
        />
      </div>
    </div>
  );
}
