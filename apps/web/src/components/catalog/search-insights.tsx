import { IconInfoCircle, IconSparkles } from '@tabler/icons-react';
import type { FacetValue, SearchMeta } from '@/lib/catalog-types';
import { FacetRow, chipClass } from './browse-parts';

/**
 * Dòng giải thích của bộ tìm kiếm: đã sửa chính tả (kèm nút tìm đúng chữ đã gõ), đã nới điều kiện,
 * và đã hiểu những gì từ câu tìm.
 */
export function SearchNotice({
  q,
  meta,
  onExact,
}: {
  q: string;
  meta: SearchMeta | undefined;
  onExact: () => void;
}) {
  if (!meta || (!meta.corrected && !meta.relaxed && meta.understood.length === 0)) return null;
  return (
    <div className="mt-3 space-y-1.5 text-sm text-ink/70">
      {meta.corrected && (
        <p className="flex items-start gap-1.5">
          <IconSparkles className="mt-0.5 size-4 shrink-0 text-navy" />
          <span>
            Đang hiện kết quả cho <b className="font-semibold text-navy">{meta.corrected}</b>.{' '}
            <button
              type="button"
              onClick={onExact}
              className="font-medium text-ink/60 underline underline-offset-2 transition hover:text-navy"
            >
              Vẫn tìm “{q}”
            </button>
          </span>
        </p>
      )}
      {meta.relaxed && (
        <p className="flex items-start gap-1.5">
          <IconInfoCircle className="mt-0.5 size-4 shrink-0 text-champagne-600" />
          {meta.relaxed}
        </p>
      )}
      {meta.understood.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] text-ink/55">Đã hiểu:</span>
          {meta.understood.map((u) => (
            <span
              key={`${u.kind}-${u.label}`}
              className="rounded-lg bg-champagne-50 px-2 py-0.5 text-xs font-medium text-navy"
            >
              {u.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Chips({
  values,
  active,
  onPick,
}: {
  values: FacetValue[];
  active?: string;
  onPick: (value?: string) => void;
}) {
  return values.map((v) => (
    <button
      key={v.value}
      type="button"
      aria-pressed={v.value === active}
      className={chipClass(v.value === active, 'sm')}
      onClick={() => onPick(v.value === active ? undefined : v.value)}
    >
      {v.label}
      <span className="text-xs font-normal text-ink/45">{v.count}</span>
    </button>
  ));
}

export interface FacetSelection {
  brand?: string;
  location?: string;
  condition?: string;
  inStock: boolean;
  official: boolean;
}

/** Các hàng lọc theo kết quả tìm: chỉ hiện hàng có từ 2 lựa chọn trở lên hoặc đang được chọn */
export function SearchFacetRows({
  meta,
  value,
  onChange,
}: {
  meta: SearchMeta | undefined;
  value: FacetSelection;
  onChange: (patch: Record<string, string | undefined>) => void;
}) {
  if (!meta) return null;
  const { brands, locations, conditions, inStock, official } = meta.facets;
  const shows = (values: FacetValue[], active?: string) => values.length > 1 || !!active;
  return (
    // Màn lớn xếp 2 cột để thanh lọc không đẩy sản phẩm xuống quá sâu
    <div className="grid divide-y divide-ink/[0.06] lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
      {shows(brands, value.brand) && (
        <FacetRow label="Hãng">
          <Chips values={brands} active={value.brand} onPick={(brand) => onChange({ brand })} />
        </FacetRow>
      )}
      {shows(locations, value.location) && (
        <FacetRow label="Nơi bán">
          <Chips
            values={locations}
            active={value.location}
            onPick={(location) => onChange({ location })}
          />
        </FacetRow>
      )}
      {(shows(conditions, value.condition) || inStock > 0 || official > 0) && (
        <FacetRow label="Tình trạng">
          <Chips
            values={conditions}
            active={value.condition}
            onPick={(condition) => onChange({ condition })}
          />
          <button
            type="button"
            aria-pressed={value.inStock}
            className={chipClass(value.inStock, 'sm')}
            onClick={() => onChange({ inStock: value.inStock ? undefined : 'true' })}
          >
            Còn hàng
            <span className="text-xs font-normal text-ink/45">{inStock}</span>
          </button>
          {(official > 0 || value.official) && (
            <button
              type="button"
              aria-pressed={value.official}
              className={chipClass(value.official, 'sm')}
              onClick={() => onChange({ official: value.official ? undefined : 'true' })}
            >
              Shop chính hãng
              <span className="text-xs font-normal text-ink/45">{official}</span>
            </button>
          )}
        </FacetRow>
      )}
    </div>
  );
}
