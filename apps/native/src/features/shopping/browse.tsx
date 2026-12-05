/**
 * Thanh sắp xếp và bộ lọc của trang danh mục, tìm kiếm, trang shop, giống apps/web/src/components/catalog/
 * browse-parts.tsx và search-insights.tsx: khoảng giá (mức giá của danh mục), sao, hãng chọn nhiều (CAT-05),
 * thông số (CAT-06), và khi tìm bằng từ khóa thì nơi bán, mới/cũ, còn hàng, shop chính hãng (SRC-02).
 * Mọi lựa chọn trong bảng lọc là bản nháp, bấm "Áp dụng" mới tìm lại.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Button, Chip, Field, Ionicons, Row, Sheet, T } from '@/components/ui';
import { readBrands, toggleBrand } from '@/lib/brand-filter';
import type {
  CategoryFilters,
  FacetValue,
  PriceRange,
  ProductSort,
  SearchMeta,
} from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { DEFAULT_PRICE_RANGES, priceRangeLabel } from '@/lib/price-range';
import { toggleSpec, writeSpecSelection, type SpecSelection } from '@/lib/specs';
import { colors, space } from '@/theme';
import { SORT_LABELS, type ProductSearchParams } from './catalog';

export interface BrowseFilter {
  sort: ProductSort;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  /** Mã hãng cách nhau bởi dấu phẩy */
  brand?: string;
  specs?: SpecSelection;
  location?: string;
  condition?: 'new' | 'used';
  inStock?: boolean;
  official?: boolean;
}

/** Tham số GET /products ứng với bộ lọc (không gồm sắp xếp) */
export function filterQuery(f: BrowseFilter): ProductSearchParams {
  return {
    minPrice: f.minPrice,
    maxPrice: f.maxPrice,
    minRating: f.minRating,
    brand: f.brand,
    specs: f.specs ? writeSpecSelection(f.specs) : undefined,
    location: f.location,
    condition: f.condition,
    inStock: f.inStock ? 'true' : undefined,
    official: f.official ? 'true' : undefined,
  };
}

/** Số bộ lọc đang bật (giá và sao tính mỗi thứ một) */
export function activeFilterCount(f: BrowseFilter): number {
  const specCount = Object.values(f.specs ?? {}).reduce((n, v) => n + v.length, 0);
  return (
    (f.minPrice !== undefined || f.maxPrice !== undefined ? 1 : 0) +
    (f.minRating !== undefined ? 1 : 0) +
    readBrands(f.brand).length +
    specCount +
    [f.location, f.condition, f.inStock, f.official].filter(Boolean).length
  );
}

/** Chỉ giữ sắp xếp, bỏ mọi bộ lọc */
export const clearFilters = (f: BrowseFilter): BrowseFilter => ({ sort: f.sort });

const toInt = (s: string) => {
  const digits = s.replace(/\D/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : undefined;
};
const moneyText = (n: number | undefined) => (n !== undefined ? formatNumber(n) : '');

const RATINGS = [5, 4, 3];
/** Số hàng thông số hiện sẵn; nhiều hơn thì bấm "Thêm bộ lọc" */
const SPEC_ROWS_SHOWN = 3;

function FacetRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>
    </View>
  );
}

/** Chip của một hàng lọc kèm số sản phẩm */
function FacetChips({
  values,
  active,
  onPick,
}: {
  values: FacetValue[];
  active: string[];
  onPick: (value: string) => void;
}) {
  return values.map((v) => (
    <Chip
      key={v.value}
      label={`${v.label} (${formatNumber(v.count)})`}
      active={active.includes(v.value)}
      onPress={() => onPick(v.value)}
    />
  ));
}

/** Hàng lọc hãng và thông số của danh mục */
function CategoryRows({
  filters,
  draft,
  set,
}: {
  filters: CategoryFilters;
  draft: BrowseFilter;
  set: (patch: Partial<BrowseFilter>) => void;
}) {
  const [all, setAll] = useState(false);
  const specs = draft.specs ?? {};
  // Hàng đang lọc luôn hiện
  const shown = filters.specs.filter((s, i) => all || i < SPEC_ROWS_SHOWN || specs[s.key]?.length);
  const more = filters.specs.length - shown.length;
  return (
    <>
      {filters.brands.length > 1 || draft.brand ? (
        <FacetRow label="Hãng">
          <FacetChips
            values={filters.brands}
            active={readBrands(draft.brand)}
            onPick={(slug) => set({ brand: toggleBrand(draft.brand, slug) })}
          />
        </FacetRow>
      ) : null}
      {shown.map((s) => (
        <FacetRow key={s.key} label={s.label}>
          <FacetChips
            values={s.values}
            active={specs[s.key] ?? []}
            onPick={(value) => set({ specs: toggleSpec(specs, s.key, value) })}
          />
        </FacetRow>
      ))}
      {filters.specs.length > SPEC_ROWS_SHOWN && (more > 0 || all) ? (
        <Pressable onPress={() => setAll(!all)} hitSlop={6}>
          <T bold color={colors.primary} style={{ fontSize: 13 }}>
            {all ? 'Thu gọn bộ lọc' : `Thêm ${more} bộ lọc`}
          </T>
        </Pressable>
      ) : null}
    </>
  );
}

/** Hàng lọc theo kết quả tìm: chỉ hiện hàng có từ 2 lựa chọn hoặc đang chọn */
function SearchRows({
  facets,
  draft,
  set,
}: {
  facets: SearchMeta['facets'];
  draft: BrowseFilter;
  set: (patch: Partial<BrowseFilter>) => void;
}) {
  const shows = (values: FacetValue[], active?: string) => values.length > 1 || !!active;
  return (
    <>
      {shows(facets.brands, draft.brand) ? (
        <FacetRow label="Hãng">
          <FacetChips
            values={facets.brands}
            active={readBrands(draft.brand)}
            onPick={(slug) => set({ brand: toggleBrand(draft.brand, slug) })}
          />
        </FacetRow>
      ) : null}
      {shows(facets.locations, draft.location) ? (
        <FacetRow label="Nơi bán">
          <FacetChips
            values={facets.locations}
            active={draft.location ? [draft.location] : []}
            onPick={(v) => set({ location: v === draft.location ? undefined : v })}
          />
        </FacetRow>
      ) : null}
      {shows(facets.conditions, draft.condition) || facets.inStock > 0 || facets.official > 0 ? (
        <FacetRow label="Tình trạng">
          <FacetChips
            values={facets.conditions}
            active={draft.condition ? [draft.condition] : []}
            onPick={(v) =>
              set({ condition: v === draft.condition ? undefined : (v as 'new' | 'used') })
            }
          />
          <Chip
            label={`Còn hàng (${formatNumber(facets.inStock)})`}
            active={!!draft.inStock}
            onPress={() => set({ inStock: !draft.inStock || undefined })}
          />
          {facets.official > 0 || draft.official ? (
            <Chip
              label={`Shop chính hãng (${formatNumber(facets.official)})`}
              active={!!draft.official}
              onPress={() => set({ official: !draft.official || undefined })}
            />
          ) : null}
        </FacetRow>
      ) : null}
    </>
  );
}

export function BrowseToolbar({
  value,
  sorts,
  onChange,
  total,
  priceRanges,
  categoryFilters,
  searchFacets,
}: {
  value: BrowseFilter;
  sorts: ProductSort[];
  onChange: (next: BrowseFilter) => void;
  total?: number;
  /** Mức giá lọc nhanh của danh mục; trống thì dùng mức mặc định */
  priceRanges?: PriceRange[];
  /** Hãng và thông số của danh mục (GET /products/filters) */
  categoryFilters?: CategoryFilters;
  /** Bộ lọc theo kết quả tìm (trường `search.facets` của GET /products) */
  searchFacets?: SearchMeta['facets'];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<BrowseFilter>(value);
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const count = activeFilterCount(value);
  const ranges = priceRanges?.length ? priceRanges : DEFAULT_PRICE_RANGES;

  const set = (patch: Partial<BrowseFilter>) => setDraft((d) => ({ ...d, ...patch }));
  const openSheet = () => {
    setDraft(value);
    setMin(moneyText(value.minPrice));
    setMax(moneyText(value.maxPrice));
    setOpen(true);
  };
  const minN = toInt(min);
  const maxN = toInt(max);
  const invalid = minN !== undefined && maxN !== undefined && minN > maxN;

  return (
    <View style={{ gap: space.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {sorts.map((s) => (
          <Chip
            key={s}
            label={SORT_LABELS[s]}
            active={value.sort === s}
            onPress={() => onChange({ ...value, sort: s })}
          />
        ))}
      </ScrollView>
      <Row between>
        <T variant="caption">{total !== undefined ? `${formatNumber(total)} sản phẩm` : ' '}</T>
        <Pressable onPress={openSheet} hitSlop={6}>
          <Row gap={4}>
            <Ionicons
              name="funnel-outline"
              size={16}
              color={count ? colors.primary : colors.muted}
            />
            <T color={count ? colors.primary : colors.text}>Lọc{count ? ` (${count})` : ''}</T>
          </Row>
        </Pressable>
      </Row>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Bộ lọc"
        footer={
          <Row>
            <Button
              title="Bỏ lọc"
              variant="secondary"
              flex
              onPress={() => {
                onChange(clearFilters(value));
                setOpen(false);
              }}
            />
            <Button
              title="Áp dụng"
              flex
              disabled={invalid}
              onPress={() => {
                onChange({ ...draft, sort: value.sort, minPrice: minN, maxPrice: maxN });
                setOpen(false);
              }}
            />
          </Row>
        }
      >
        <View style={{ gap: space.md }}>
          <FacetRow label="Khoảng giá">
            {ranges.map((r) => (
              <Chip
                key={priceRangeLabel(r)}
                label={priceRangeLabel(r)}
                active={minN === r.min && maxN === r.max}
                onPress={() => {
                  setMin(moneyText(r.min));
                  setMax(moneyText(r.max));
                }}
              />
            ))}
          </FacetRow>
          <Row>
            <Field
              style={{ flex: 1 }}
              placeholder="Từ (đ)"
              keyboardType="number-pad"
              value={min}
              onChangeText={(t) => setMin(moneyText(toInt(t)))}
            />
            <T muted>–</T>
            <Field
              style={{ flex: 1 }}
              placeholder="Đến (đ)"
              keyboardType="number-pad"
              value={max}
              onChangeText={(t) => setMax(moneyText(toInt(t)))}
            />
          </Row>
          {invalid ? (
            <T variant="caption" color={colors.danger}>
              Giá từ phải nhỏ hơn giá đến.
            </T>
          ) : minN !== undefined || maxN !== undefined ? (
            <T variant="caption">
              {minN !== undefined ? `Từ ${formatMoney(minN)} ` : ''}
              {maxN !== undefined ? `đến ${formatMoney(maxN)}` : ''}
            </T>
          ) : null}
          <FacetRow label="Đánh giá">
            {RATINGS.map((r) => (
              <Chip
                key={r}
                label={r === 5 ? '5 sao' : `Từ ${r} sao`}
                active={draft.minRating === r}
                onPress={() => set({ minRating: draft.minRating === r ? undefined : r })}
              />
            ))}
          </FacetRow>
          {categoryFilters ? (
            <CategoryRows filters={categoryFilters} draft={draft} set={set} />
          ) : null}
          {searchFacets ? <SearchRows facets={searchFacets} draft={draft} set={set} /> : null}
        </View>
      </Sheet>
    </View>
  );
}
