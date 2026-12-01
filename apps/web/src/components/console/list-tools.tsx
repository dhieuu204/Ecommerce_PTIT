import { IconSearch, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/hooks/use-debounced';
import { cn } from '@/lib/utils';

/** Thẻ trắng của các trang danh sách */
export const PANEL = 'rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]';

/** Đọc và đổi bộ lọc trên đường dẫn; đổi bộ lọc thì về trang 1 */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const update = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (!('page' in next)) p.delete('page');
    setParams(p, { replace: true });
  };
  return { params, update, page: Math.max(1, Number(params.get('page')) || 1) };
}

/** Hàng tab lọc trạng thái, có số đếm */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: Array<{ value: T; label: string; count?: number; alert?: boolean }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <nav
      className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      aria-label={label}
    >
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            onClick={() => onChange(t.value)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm whitespace-nowrap transition',
              active
                ? 'border-navy font-semibold text-navy'
                : 'border-transparent text-ink/60 hover:text-navy',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums',
                  t.alert && t.count > 0
                    ? 'bg-red-100 text-red-700'
                    : active
                      ? 'bg-navy text-white'
                      : 'bg-muted text-muted-foreground',
                )}
              >
                {t.count.toLocaleString('vi-VN')}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** Ô tìm trong danh sách: gõ xong mới tìm, có nút xóa */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (q: string) => void;
  placeholder: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const typed = useDebounced(text.trim(), 400);
  useEffect(() => {
    if (typed !== value) onChange(typed);
  }, [typed]);
  return (
    <div className={cn('relative', className)}>
      <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={100}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 rounded-lg bg-white pr-8 pl-9"
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText('');
            onChange('');
          }}
          aria-label="Xóa tìm kiếm"
          className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-ink"
        >
          <IconX className="size-4" />
        </button>
      )}
    </div>
  );
}
