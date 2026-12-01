import { IconBuildingStore, IconTicket, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { shortValue, voucherDiscountText } from '@/components/catalog/voucher-ticket';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { Pager } from '@/components/console/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { myVouchersKey, savedVoucherIdsKey } from '@/hooks/use-saved-vouchers';
import { API, ApiError, api } from '@/lib/api';
import type { WalletPage, WalletTab, WalletVoucher } from '@/lib/catalog-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AccountCard } from './account-parts';

const PAGE_SIZE = 12;
const TABS: Array<{ value: WalletTab; label: string }> = [
  { value: 'USABLE', label: 'Còn dùng được' },
  { value: 'USED', label: 'Đã dùng' },
  { value: 'EXPIRED', label: 'Hết hiệu lực' },
];

/**
 * Tài khoản › Kho voucher (VCH-05): voucher đã lưu chia 3 tab, ô nhập mã để lưu. Bước đặt hàng tự áp mã đã
 * lưu giảm nhiều nhất.
 */
export function VouchersPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') ?? 'USABLE') as WalletTab;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: [...myVouchersKey, tab, page],
    queryFn: () =>
      api<WalletPage>(`${API.market}/me/vouchers`, {
        query: { tab, page, pageSize: PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const go = (next: { tab?: WalletTab; page?: number }) => {
    const p = new URLSearchParams(params);
    if (next.tab) {
      if (next.tab === 'USABLE') p.delete('tab');
      else p.set('tab', next.tab);
      p.delete('page');
    }
    if (next.page) p.set('page', String(next.page));
    setParams(p, { replace: true });
  };
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: myVouchersKey }),
      qc.invalidateQueries({ queryKey: savedVoucherIdsKey }),
    ]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) return;
    setSaving(true);
    setError(null);
    try {
      const v = await api<WalletVoucher>(`${API.market}/me/vouchers`, {
        method: 'POST',
        body: { code: value },
      });
      setCode('');
      toast.success(`Đã lưu mã ${v.code}`);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa lưu được mã, bạn thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (v: WalletVoucher) => {
    try {
      await api(`${API.market}/me/vouchers/${v.id}`, { method: 'DELETE' });
      toast.success(`Đã bỏ mã ${v.code} khỏi kho.`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa bỏ được mã, bạn thử lại.');
    }
  };

  const counts = list.data?.counts;
  return (
    <AccountCard
      title="Kho voucher"
      description="Mã đã lưu được tự áp khi thanh toán đơn đủ điều kiện."
    >
      <div className="px-5 py-5 md:px-7">
        <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <Input
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setError(null);
              }}
              placeholder="Nhập mã voucher"
              maxLength={20}
              aria-label="Mã voucher"
              aria-invalid={!!error}
              className="h-10 uppercase"
            />
            {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
          </div>
          <Button type="submit" className="h-10 px-5" disabled={!code.trim() || saving}>
            Lưu mã
          </Button>
        </form>

        <nav
          className="mt-5 flex gap-1 overflow-x-auto border-b border-ink/[0.08] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Trạng thái voucher"
        >
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => go({ tab: t.value })}
              className={cn(
                '-mb-px shrink-0 border-b-2 px-3 py-3 text-sm whitespace-nowrap transition',
                tab === t.value
                  ? 'border-navy font-semibold text-navy'
                  : 'border-transparent text-ink/60 hover:text-navy',
              )}
            >
              {t.label}
              {counts ? ` (${counts[t.value]})` : ''}
            </button>
          ))}
        </nav>

        <div className="mt-4">
          {list.isPending ? (
            <div className="grid gap-3 md:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-28 rounded-lg" />
              ))}
            </div>
          ) : list.isError ? (
            <LoadError message={list.error.message} onRetry={() => list.refetch()} />
          ) : list.data.items.length === 0 ? (
            <EmptyState
              icon={IconTicket}
              title={
                tab === 'USABLE'
                  ? 'Chưa có voucher dùng được'
                  : tab === 'USED'
                    ? 'Chưa dùng voucher nào'
                    : 'Không có voucher hết hiệu lực'
              }
              text={
                tab === 'USABLE'
                  ? 'Bấm "Lưu" ở mã giảm giá trên trang chủ, trang shop hoặc nhập mã ở trên.'
                  : undefined
              }
            />
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                {list.data.items.map((v) => (
                  <WalletCard key={v.id} v={v} tab={tab} onRemove={() => void remove(v)} />
                ))}
              </div>
              <Pager
                page={page}
                pageSize={PAGE_SIZE}
                total={list.data.total}
                onChange={(p) => go({ page: p })}
                className="mt-4"
              />
            </>
          )}
        </div>
      </div>
    </AccountCard>
  );
}

function WalletCard({
  v,
  tab,
  onRemove,
}: {
  v: WalletVoucher;
  tab: WalletTab;
  onRemove: () => void;
}) {
  const usable = tab === 'USABLE';
  const ship = v.discountType === 'SHIPPING';
  const left = v.quantity - v.usedCount;
  return (
    <article className="flex min-h-28 overflow-hidden rounded-lg border border-ink/10 bg-card">
      <div
        className={cn(
          'relative flex w-[5.5rem] shrink-0 flex-col items-center justify-center px-2 text-center text-white',
          !usable
            ? 'bg-ink/30'
            : ship
              ? 'bg-ship'
              : 'bg-gradient-to-br from-header-from to-header-to',
        )}
      >
        <span
          aria-hidden
          className="absolute inset-y-1.5 -left-[3px] flex flex-col justify-between"
        >
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="size-1.5 rounded-full bg-card" />
          ))}
        </span>
        {ship ? (
          <span className="text-[15px] leading-tight font-extrabold uppercase italic">
            Free
            <br />
            Ship
          </span>
        ) : (
          <>
            <span className="text-[11px] font-medium opacity-90">Giảm</span>
            <span className="text-xl leading-tight font-bold">{shortValue(v)}</span>
          </>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-sm leading-snug font-bold text-charcoal">
            {voucherDiscountText(v)}
          </div>
          <div className="mt-0.5 text-xs text-ink/55">
            {v.minOrder > 0 ? `Đơn từ ${formatMoney(v.minOrder)}` : 'Cho mọi đơn hàng'}
            <span className="text-ink/30"> · </span>
            <span className="font-medium">{v.code}</span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-ink/55">
            <IconBuildingStore className="size-3.5 shrink-0" />
            {v.shop ? (
              <Link to={`/shop/${v.shop.id}`} className="truncate hover:text-navy">
                {v.shop.name}
              </Link>
            ) : (
              <span className="font-medium text-navy">Voucher sàn, mọi shop</span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              'min-w-0 truncate text-xs',
              usable && v.state === 'UPCOMING' ? 'font-medium text-champagne-600' : 'text-ink/50',
            )}
          >
            {tab === 'USED'
              ? `Đã dùng ${v.usedByMe} lượt`
              : tab === 'EXPIRED'
                ? left <= 0 && new Date(v.endAt) > new Date()
                  ? 'Đã hết lượt'
                  : `Hết hạn ${formatDateTime(v.endAt)}`
                : v.state === 'UPCOMING'
                  ? `Dùng từ ${formatDateTime(v.startAt)}`
                  : `HSD ${formatDateTime(v.endAt)}`}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Bỏ mã ${v.code} khỏi kho`}
              title="Bỏ khỏi kho"
              className="rounded-full p-1.5 text-ink/40 transition hover:bg-ivory hover:text-red-600"
            >
              <IconTrash className="size-4" />
            </button>
            {usable && v.state === 'RUNNING' && (
              <Link
                to={v.shop ? `/shop/${v.shop.id}` : '/'}
                className="inline-flex h-7 items-center rounded-lg bg-navy px-3 text-xs font-semibold text-white transition hover:bg-navy-900"
              >
                Dùng ngay
              </Link>
            )}
          </span>
        </div>
      </div>
    </article>
  );
}
