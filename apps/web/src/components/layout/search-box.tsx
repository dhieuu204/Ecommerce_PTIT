import {
  IconArrowRight,
  IconClock,
  IconPhotoOff,
  IconSearch,
  IconSparkles,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useProductSearch } from '@/components/catalog/browse-query';
import { CategoryIcon } from '@/components/catalog/category-icon';
import { OfficialBadge } from '@/components/catalog/official-badge';
import { ShopLogo } from '@/components/console/shop-logo';
import { useCategories } from '@/hooks/use-catalog';
import { API, api } from '@/lib/api';
import type { ShopSummary } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { clearRecentSearches, pushRecentSearch, readRecentSearches } from '@/lib/recent-searches';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Gõ từ chừng này ký tự thì gợi ý sản phẩm */
const MIN_CHARS = 2;
/** Chờ ngừng gõ chừng này mili giây mới gọi API, để không gọi mỗi phím */
const DEBOUNCE_MS = 250;
const SUGGEST_COUNT = 5;
const SUGGEST_SHOPS = 3;
const SUGGEST_CATEGORIES = 3;

const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

const PANEL_LABEL = 'px-4 pt-2 pb-1 text-xs font-semibold text-ink/55';

/**
 * Ô tìm kiếm trên header: trắng bo góc, nút kính lúp cam. Gõ từ 2 ký tự thì gợi ý sản phẩm (ảnh, tên, giá,
 * shop), danh mục, shop, và hỏi lại khi gõ sai chính tả; ô trống thì hiện tìm gần đây và danh mục. Mũi tên
 * lên/xuống chọn sản phẩm, Enter mở sản phẩm đang chọn (không chọn thì sang trang kết quả /tim-kiem?q=...),
 * Esc đóng. Ở trang tìm kiếm ô giữ từ khóa đang tìm.
 */
export function SearchBox({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const current = pathname === '/tim-kiem' ? (params.get('q') ?? '') : '';
  // key: đổi từ khóa trên đường dẫn (bấm quay lại) thì ô tìm hiện đúng từ khóa đó
  return <SearchBoxInner key={current} initial={current} className={className} />;
}

function SearchBoxInner({ initial, className }: { initial: string; className?: string }) {
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [debounced, setDebounced] = useState(initial.trim());
  const [open, setOpen] = useState(false);
  /** Gợi ý đang chọn bằng bàn phím; -1 = chưa chọn */
  const [active, setActive] = useState(-1);
  const { pathname } = useLocation();

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [value]);
  // Chuyển trang thì đóng gợi ý
  useEffect(() => setOpen(false), [pathname]);

  const typing = debounced.length >= MIN_CHARS;
  const results = useProductSearch(
    { q: debounced, sort: 'relevance', pageSize: SUGGEST_COUNT },
    open && typing,
  );
  const items = typing ? (results.data?.items ?? []) : [];
  const corrected = typing ? (results.data?.search?.corrected ?? null) : null;
  const shopParams = { q: debounced, pageSize: SUGGEST_SHOPS };
  const shopResults = useQuery({
    queryKey: ['shops', shopParams],
    queryFn: () => api<Page<ShopSummary>>(`${API.market}/shops`, { query: shopParams }),
    enabled: open && typing,
    staleTime: 60_000,
  });
  const shops = typing ? (shopResults.data?.items ?? []) : [];
  const categories = useCategories();
  const matchedCategories = useMemo(() => {
    if (!typing) return [];
    const needle = fold(debounced);
    return (categories.data ?? [])
      .flatMap((c) => [c, ...(c.children ?? []).map((child) => ({ ...child, icon: c.icon }))])
      .filter((c) => fold(c.name).includes(needle))
      .slice(0, SUGGEST_CATEGORIES);
  }, [categories.data, debounced, typing]);
  const [recent, setRecent] = useState<string[]>(readRecentSearches);
  const showPanel = open && (typing || recent.length > 0 || (categories.data?.length ?? 0) > 0);

  const go = (to: string) => {
    setOpen(false);
    inputRef.current?.blur();
    navigate(to);
  };
  const searchFor = (text: string) => {
    setRecent(pushRecentSearch(text));
    go(`/tim-kiem?q=${encodeURIComponent(text)}`);
  };
  const submit = () => {
    const q = value.trim();
    if (!q) {
      inputRef.current?.focus();
      return;
    }
    searchFor(q);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && items.length) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp' && items.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0 && items[active]) {
      e.preventDefault();
      go(`/san-pham/${items[active].id}`);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div
      className={cn('relative', className)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form
        role="search"
        className="group flex h-10 w-full items-center rounded-lg bg-card pr-1 pl-4 shadow-[0_6px_20px_-12px_rgba(0,0,0,0.45)] transition focus-within:ring-2 focus-within:ring-white/70 md:h-[42px]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          ref={inputRef}
          type="search"
          name="q"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          maxLength={100}
          autoComplete="off"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label="Tìm sản phẩm"
          placeholder="Bạn cần tìm gì?"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink/45 [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          aria-label="Tìm kiếm"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-navy text-white transition hover:bg-navy-900 active:scale-95 md:size-[34px]"
        >
          <IconSearch className="size-[18px] [stroke-width:2]" />
        </button>
      </form>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl bg-card text-ink shadow-[0_24px_48px_-16px_rgba(15,26,61,0.35)] ring-1 ring-black/5 animate-in fade-in-0 slide-in-from-top-1 duration-150">
          {typing ? (
            <>
              <div className="max-h-[min(70vh,36rem)] overflow-y-auto">
                {corrected && (
                  <button
                    type="button"
                    onClick={() => searchFor(corrected)}
                    className="flex w-full items-center gap-2 border-b border-ink/[0.06] px-4 py-2.5 text-left text-sm text-ink/70 transition-colors hover:bg-ivory"
                  >
                    <IconSparkles className="size-4 shrink-0 text-navy" />
                    <span className="truncate">
                      Có phải bạn muốn tìm <b className="font-semibold text-navy">{corrected}</b>?
                    </span>
                  </button>
                )}
                <ul id={listId} role="listbox" aria-label="Gợi ý sản phẩm" className="py-2">
                  {results.isPending && items.length === 0 ? (
                    Array.from({ length: 3 }, (_, i) => (
                      <li key={i} className="flex items-center gap-3 px-4 py-2">
                        <span className="size-12 shrink-0 animate-pulse rounded-lg bg-mist" />
                        <span className="flex-1 space-y-1.5">
                          <span className="block h-3.5 w-3/4 animate-pulse rounded bg-mist" />
                          <span className="block h-3 w-1/3 animate-pulse rounded bg-mist" />
                        </span>
                      </li>
                    ))
                  ) : items.length === 0 ? (
                    <li className="px-4 py-6 text-center text-sm text-ink/55">
                      Không thấy sản phẩm nào khớp “{debounced}”.
                    </li>
                  ) : (
                    items.map((p, i) => (
                      <li
                        key={p.id}
                        id={`${listId}-${i}`}
                        role="option"
                        aria-selected={i === active}
                      >
                        <Link
                          to={`/san-pham/${p.id}`}
                          onClick={() => setOpen(false)}
                          onMouseEnter={() => setActive(i)}
                          className={cn(
                            'flex items-center gap-3 px-4 py-2 transition-colors',
                            i === active ? 'bg-ivory' : 'hover:bg-ivory',
                          )}
                        >
                          <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card ring-1 ring-ivory-200">
                            {p.image ? (
                              <img
                                src={p.image}
                                alt=""
                                className="size-full object-contain p-0.5"
                              />
                            ) : (
                              <IconPhotoOff className="size-5 text-ink/30" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-charcoal">
                              {p.name}
                            </span>
                            <span className="block truncate text-xs text-ink/55">
                              {p.shop.name}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-bold text-navy">
                            {formatMoney(p.minPrice)}
                          </span>
                        </Link>
                      </li>
                    ))
                  )}
                </ul>
                {matchedCategories.length > 0 && (
                  <div className="border-t border-ink/[0.06] pb-2.5">
                    <p className={PANEL_LABEL}>Danh mục</p>
                    <div className="flex flex-wrap gap-2 px-4 pt-1">
                      {matchedCategories.map((c) => (
                        <Link
                          key={c.id}
                          to={`/danh-muc/${c.slug}`}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-ivory px-3 py-1.5 text-[13px] font-medium text-charcoal transition-colors hover:bg-navy hover:text-white"
                        >
                          <CategoryIcon icon={c.icon} className="size-4" />
                          {c.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                {shops.length > 0 && (
                  <div className="border-t border-ink/[0.06] pb-1.5">
                    <p className={PANEL_LABEL}>Shop</p>
                    {shops.map((s) => (
                      <Link
                        key={s.id}
                        to={`/shop/${s.id}`}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 px-4 py-1.5 transition-colors hover:bg-ivory"
                      >
                        <ShopLogo
                          url={s.logoUrl}
                          className="size-8 rounded-full ring-1 ring-ink/10"
                        />
                        <span className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-charcoal">
                            {s.name}
                          </span>
                          {s.official && <OfficialBadge />}
                        </span>
                        <span className="shrink-0 text-xs text-ink/55">
                          {s.location ? `${s.location} · ` : ''}
                          {s.matchedCount} sản phẩm
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={submit}
                className="group flex w-full items-center justify-between gap-2 bg-ivory px-4 py-3 text-left text-sm font-semibold text-navy transition-colors hover:bg-champagne-50"
              >
                <span className="truncate">Xem tất cả kết quả cho “{value.trim()}”</span>
                <IconArrowRight className="size-4 shrink-0 [stroke-width:2] transition group-hover:translate-x-0.5" />
              </button>
            </>
          ) : (
            <div className="p-4">
              {recent.length > 0 && (
                <div className="mb-4">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-ink/55">Tìm gần đây</p>
                    <button
                      type="button"
                      onClick={() => {
                        clearRecentSearches();
                        setRecent([]);
                      }}
                      className="text-xs font-medium text-ink/50 transition hover:text-navy"
                    >
                      Xóa
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => searchFor(r)}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-ink/10 px-2.5 py-1 text-[13px] text-charcoal transition-colors hover:border-navy/40 hover:text-navy"
                      >
                        <IconClock className="size-3.5 shrink-0 text-ink/40" />
                        <span className="truncate">{r}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="mb-3 text-xs font-semibold text-ink/55">Tìm theo danh mục</p>
              <div className="flex flex-wrap gap-2">
                {categories.data?.slice(0, 9).map((c) => (
                  <Link
                    key={c.id}
                    to={`/danh-muc/${c.slug}`}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ivory px-3 py-1.5 text-[13px] font-medium text-charcoal transition-colors hover:bg-navy hover:text-white"
                  >
                    <CategoryIcon icon={c.icon} className="size-4" />
                    {c.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
