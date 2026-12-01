import { IconArrowDown, IconArrowUp, IconPhotoOff, IconSearch, IconX } from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useProductSearch } from '@/components/catalog/browse-query';
import { inputClass } from '@/components/console/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/hooks/use-debounced';
import { API, api } from '@/lib/api';
import type {
  ProductDetail,
  PublicShop,
  SellerProduct,
  SellerProductRow,
  ShopListPage,
} from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Entity {
  id: string;
  name: string;
  image: string | null;
  note: string;
}

/** Danh sách đã chọn (xếp thứ tự, bỏ) và ô tìm để thêm. `null` trong `chosen`: đang tải hoặc không còn bán */
function Picker({
  ids,
  onChange,
  max,
  chosen,
  results,
  query,
  onQuery,
  searching,
  placeholder,
  goneText,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
  chosen: Array<{ data: Entity | null; gone: boolean }>;
  results: Entity[];
  query: string;
  onQuery: (q: string) => void;
  searching: boolean;
  placeholder: string;
  goneText: string;
}) {
  const move = (i: number, by: -1 | 1) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  const addable = results.filter((r) => !ids.includes(r.id));

  return (
    <div className="space-y-2">
      {ids.length > 0 && (
        <ol className="divide-y rounded-lg border">
          {ids.map((id, i) => {
            const { data, gone } = chosen[i] ?? { data: null, gone: false };
            return (
              <li key={id} className="flex items-center gap-2.5 px-2.5 py-2">
                <Thumb src={data?.image ?? null} />
                <div className="min-w-0 flex-1">
                  <div
                    className={cn('truncate text-sm', gone ? 'text-destructive' : 'text-ink')}
                    title={data?.name}
                  >
                    {gone ? goneText : (data?.name ?? 'Đang tải…')}
                  </div>
                  {data && (
                    <div className="truncate text-xs text-muted-foreground">{data.note}</div>
                  )}
                </div>
                {max > 1 && (
                  <>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Đưa lên"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <IconArrowUp />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Đưa xuống"
                      disabled={i === ids.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <IconArrowDown />
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Bỏ chọn"
                  onClick={() => onChange(ids.filter((x) => x !== id))}
                >
                  <IconX />
                </Button>
              </li>
            );
          })}
        </ol>
      )}
      {ids.length < max && (
        <>
          <div className="relative">
            <IconSearch className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              placeholder={placeholder}
              aria-label={placeholder}
              className={cn(inputClass, 'pl-9')}
              onChange={(e) => onQuery(e.target.value)}
              // Enter trong ô tìm không gửi cả form
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
          </div>
          {query.trim().length >= 2 && (
            <ul className="max-h-56 overflow-y-auto rounded-lg border">
              {addable.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onChange([...ids, r.id])}
                    className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition hover:bg-champagne-50"
                  >
                    <Thumb src={r.image} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ink">{r.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{r.note}</span>
                    </span>
                  </button>
                </li>
              ))}
              {addable.length === 0 && (
                <li className="px-3 py-3 text-sm text-muted-foreground">
                  {searching ? 'Đang tìm…' : 'Không tìm thấy.'}
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ivory">
      {src ? (
        <img src={src} alt="" className="size-full object-contain" />
      ) : (
        <IconPhotoOff className="size-4 text-ink/30" />
      )}
    </span>
  );
}

/** Chọn sản phẩm đang bán */
export function ProductPicker({
  ids,
  onChange,
  max,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 300);
  const found = useProductSearch({ q, pageSize: 8 }, q.length >= 2);
  const chosen = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['product', id],
      queryFn: () => api<ProductDetail>(`${API.market}/products/${id}`),
    })),
  });
  return (
    <Picker
      ids={ids}
      onChange={onChange}
      max={max}
      query={query}
      onQuery={setQuery}
      searching={found.isFetching || q !== query.trim()}
      placeholder="Tìm sản phẩm để thêm"
      goneText="Sản phẩm không còn bán, sẽ không hiện"
      results={(found.data?.items ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        image: p.image,
        note: `${formatMoney(p.minPrice)} · ${p.shop.name}`,
      }))}
      chosen={chosen.map((c) => ({
        gone: c.isError,
        data: c.data
          ? {
              id: c.data.id,
              name: c.data.name,
              image: c.data.images[0]?.url ?? null,
              note: `${formatMoney(c.data.minPrice)} · ${c.data.shop.name}`,
            }
          : null,
      }))}
    />
  );
}

type KnownProduct = { id: string; name: string; image: string | null };

/** Chọn sản phẩm của shop mình. `known`: sản phẩm đã có sẵn tên và ảnh, không phải tải lại từng cái */
export function SellerProductPicker({
  ids,
  onChange,
  max,
  known = [],
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
  known?: KnownProduct[];
}) {
  const [query, setQuery] = useState('');
  const [seen, setSeen] = useState<Record<string, KnownProduct>>({});
  const q = useDebounced(query.trim(), 300);
  const params = { q, pageSize: 20 };
  const found = useQuery({
    queryKey: ['seller', 'product-picker', params],
    queryFn: () =>
      api<Page<SellerProductRow>>(`${API.market}/shops/me/products`, { query: params }),
    enabled: q.length >= 2,
  });
  const have: Record<string, KnownProduct> = {
    ...seen,
    ...Object.fromEntries(known.map((k) => [k.id, k])),
  };
  const missing = ids.filter((id) => !have[id]);
  const loaded = useQueries({
    queries: missing.map((id) => ({
      queryKey: ['seller', 'product', id, 'brief'],
      queryFn: () => api<SellerProduct>(`${API.market}/shops/me/products/${id}`),
    })),
  });
  const brief = (id: string) => {
    if (have[id]) return { gone: false, data: { ...have[id], note: '' } };
    const r = loaded[missing.indexOf(id)];
    return {
      gone: !!r?.isError,
      data: r?.data
        ? { id, name: r.data.name, image: r.data.images[0]?.url ?? null, note: '' }
        : null,
    };
  };
  return (
    <Picker
      ids={ids}
      onChange={(next) => {
        const items = found.data?.items ?? [];
        const added = items.filter((p) => next.includes(p.id));
        setSeen((s) => ({ ...s, ...Object.fromEntries(added.map((p) => [p.id, p])) }));
        onChange(next);
      }}
      max={max}
      query={query}
      onQuery={setQuery}
      searching={found.isFetching || q !== query.trim()}
      placeholder="Tìm sản phẩm của shop để thêm"
      goneText="Sản phẩm không còn, sẽ không hiện"
      results={(found.data?.items ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        image: p.image,
        note: `${formatMoney(p.minPrice)}${p.status === 'ACTIVE' ? '' : ' · đang không bán'}`,
      }))}
      chosen={ids.map(brief)}
    />
  );
}

/** Chọn shop đang bán */
export function ShopPicker({
  ids,
  onChange,
  max,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 300);
  const params = { q, pageSize: 8 };
  const found = useQuery({
    queryKey: ['shops', params],
    queryFn: () => api<ShopListPage>(`${API.market}/shops`, { query: params }),
    enabled: q.length >= 2,
  });
  const chosen = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['public-shop', id],
      queryFn: () => api<PublicShop>(`${API.market}/shops/${id}`),
    })),
  });
  return (
    <Picker
      ids={ids}
      onChange={onChange}
      max={max}
      query={query}
      onQuery={setQuery}
      searching={found.isFetching || q !== query.trim()}
      placeholder="Tìm shop để thêm"
      goneText="Shop không còn bán, sẽ không hiện"
      results={(found.data?.items ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        image: s.logoUrl,
        note: `${s.productCount} sản phẩm`,
      }))}
      chosen={chosen.map((c) => ({
        gone: c.isError || c.data?.status === 'SUSPENDED',
        data: c.data
          ? {
              id: c.data.id,
              name: c.data.name,
              image: c.data.logoUrl,
              note: `${c.data.productCount} sản phẩm`,
            }
          : null,
      }))}
    />
  );
}
