import { IconBuildingStore, IconCheck } from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useProductSearch } from '@/components/catalog/browse-query';
import { useSavedVouchers } from '@/hooks/use-saved-vouchers';
import { dayMonth, shortValue } from '@/components/catalog/voucher-ticket';
import { Skeleton } from '@/components/ui/skeleton';
import { HOME_BEST_SELLING } from './home-sections';
import { API, api } from '@/lib/api';
import type { Voucher } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Đơn tối thiểu gọn để vừa vé hẹp: 300000 → "300K", 2000000 → "2 triệu" */
function minOrderText(n: number): string {
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return formatMoney(n);
}

/** Hạn dùng: còn ít ngày thì đếm ngược cho gấp, còn lâu thì ghi ngày */
function expiryText(endAt: string): { text: string; soon: boolean } {
  const days = Math.ceil((new Date(endAt).getTime() - Date.now()) / DAY_MS);
  if (days <= 1) return { text: 'Hết hạn hôm nay', soon: true };
  if (days <= 3) return { text: `Còn ${days} ngày`, soon: true };
  return { text: `HSD ${dayMonth(endAt)}`, soon: false };
}

/**
 * Khung vé chung cho mọi mã (một kiểu đồng bộ, theo vé của Shopee): cuống màu bên trái có mép trái răng
 * cưa, thân trắng bên phải; tùy chọn nhãn gập góc chìa ra mép trái.
 */
function Ticket({
  stub,
  stubClass,
  ribbon,
  className,
  children,
}: {
  stub: React.ReactNode;
  stubClass: string;
  ribbon?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'relative flex h-24 rounded-xl border border-ink/10 bg-card transition hover:shadow-[0_10px_24px_-16px_rgba(15,23,42,0.35)]',
        className,
      )}
    >
      <div
        className={cn(
          'relative flex w-[4.75rem] shrink-0 flex-col items-center justify-center rounded-l-xl text-white',
          ribbon && 'pt-3',
          stubClass,
        )}
      >
        {stub}
        {/* Mép trái răng cưa */}
        <span
          aria-hidden
          className="absolute inset-y-2.5 -left-[3px] flex flex-col justify-between"
        >
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="size-1.5 rounded-full bg-card" />
          ))}
        </span>
      </div>
      {ribbon && (
        <span className="absolute top-1.5 -left-1 z-10 rounded-r-sm bg-navy px-1.5 py-px text-[10px] font-bold text-white shadow-sm">
          {ribbon}
          {/* Nếp gập dưới nhãn */}
          <span
            aria-hidden
            className="absolute top-full left-0 border-t-4 border-l-4 border-t-navy-950 border-l-transparent"
          />
        </span>
      )}
      {children}
    </div>
  );
}

/**
 * Vé voucher: cuống cam ghi mức giảm, thân ghi điều kiện, shop (hoặc "Mọi shop" với voucher sàn) và hạn
 * dùng, nút "Lưu" trong vé. Voucher sàn có nhãn gập góc "Voucher sàn"; mã miễn phí vận chuyển (VCH-04) cuống
 * xanh ngọc, nhãn "Mã vận chuyển".
 * "Lưu" = cất vào kho voucher (VCH-05): bước thanh toán tự áp mã đã lưu giảm nhiều nhất.
 */
function VoucherCard({ v, shop }: { v: Voucher; shop: { id: string; name: string } | null }) {
  const wallet = useSavedVouchers();
  const saved = wallet.isSaved(v.id);
  const expiry = expiryText(v.endAt);
  const ship = v.discountType === 'SHIPPING';
  const save = () =>
    wallet.save(
      v,
      shop
        ? `Tự áp khi thanh toán đơn của ${shop.name} đủ điều kiện.`
        : 'Tự áp khi thanh toán đơn đủ điều kiện, ở mọi shop.',
    );

  return (
    <Ticket
      ribbon={shop ? undefined : ship ? 'Mã vận chuyển' : 'Voucher sàn'}
      stubClass={ship ? 'bg-ship' : 'bg-gradient-to-br from-header-from to-header-to'}
      stub={
        ship ? (
          <span className="text-center text-[17px] leading-[1.05] font-extrabold tracking-tight uppercase italic">
            Free
            <br />
            Ship
          </span>
        ) : (
          <>
            <span className="text-[10px] font-semibold tracking-[0.16em] uppercase opacity-90">
              Giảm
            </span>
            <span className="mt-0.5 text-[1.375rem] leading-none font-bold tracking-tight">
              {shortValue(v)}
            </span>
          </>
        )
      }
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-3 pl-4">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-charcoal" title={v.name}>
            {ship
              ? `Giảm ${shortValue(v)} phí ship`
              : v.discountType === 'PERCENT'
                ? `Giảm ${v.value}%${v.maxDiscount ? `, tối đa ${shortValue({ discountType: 'AMOUNT', value: v.maxDiscount })}` : ''}`
                : `Giảm ${formatMoney(v.value)}`}
          </div>
          <div className="mt-0.5 truncate text-xs text-ink/60">
            {v.minOrder > 0 ? `Đơn từ ${minOrderText(v.minOrder)}` : 'Cho mọi đơn hàng'}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink/45">
            {shop ? (
              <Link
                to={`/shop/${shop.id}`}
                title={shop.name}
                className="flex min-w-0 items-center gap-1 hover:text-navy focus-visible:text-navy focus-visible:outline-none"
              >
                <IconBuildingStore className="size-3.5 shrink-0" />
                <span className="truncate">{shop.name}</span>
              </Link>
            ) : (
              <span className="flex shrink-0 items-center gap-1 font-medium text-navy">
                <IconBuildingStore className="size-3.5 shrink-0" />
                <span className="truncate">Mọi shop</span>
              </span>
            )}
            <span className="text-ink/25">|</span>
            <span className={cn('shrink-0', expiry.soon && 'font-medium text-navy')}>
              {expiry.text}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saved || wallet.pending === v.id}
          aria-label={saved ? `Đã lưu mã ${v.code}` : `Lưu mã ${v.code}`}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none active:scale-[0.96] disabled:active:scale-100',
            saved ? 'border border-navy/30 text-navy' : 'bg-navy text-white hover:bg-navy-900',
          )}
        >
          {saved && <IconCheck className="size-3.5 [stroke-width:2.25]" />}
          {saved ? 'Đã lưu' : 'Lưu'}
        </button>
      </div>
    </Ticket>
  );
}

/** Tối đa bao nhiêu vé trong dải, và bao nhiêu vé dành cho voucher sàn */
const STRIP_SIZE = 4;
const PLATFORM_SLOTS = 2;

/**
 * Khối "Mã giảm giá" dưới đầu trang: tối đa 2 voucher sàn (GET /vouchers/platform, áp cho mọi shop) đứng
 * trước, còn lại là voucher shop sắp hết hạn nhất của các shop bán chạy (GET /shops/{id}/vouchers), tổng tối
 * đa 4 vé. Có mã miễn phí vận chuyển (VCH-04) thì dành một vé cho mã giảm nhiều nhất.
 */
function VoucherStrip({ title }: { title: string | null }) {
  const platform = useQuery({
    queryKey: ['platform-vouchers'],
    queryFn: () => api<Voucher[]>(`${API.market}/vouchers/platform`),
    staleTime: 60_000,
  });
  const products = useProductSearch(HOME_BEST_SELLING);
  const shops = [
    ...new Map((products.data?.items ?? []).map((p) => [p.shop.id, p.shop])).values(),
  ].slice(0, 4);
  const lists = useQueries({
    queries: shops.map((s) => ({
      queryKey: ['shop-vouchers', s.id],
      queryFn: () => api<Voucher[]>(`${API.market}/shops/${s.id}/vouchers`),
      staleTime: 60_000,
    })),
  });
  const loading = platform.isPending || products.isPending || lists.some((l) => l.isPending);
  const all = platform.data ?? [];
  const shipPick = all
    .filter((v) => v.discountType === 'SHIPPING')
    .sort((a, b) => b.value - a.value)
    .slice(0, 1)
    .map((v) => ({ v, shop: null }));
  const platformPicks = [
    ...all
      .filter((v) => v.discountType !== 'SHIPPING')
      .slice(0, PLATFORM_SLOTS - shipPick.length)
      .map((v) => ({ v, shop: null })),
    ...shipPick,
  ];
  const shopPicks = lists
    .flatMap((l, i) => (l.data ?? []).map((v) => ({ v, shop: shops[i]! })))
    .sort((a, b) => a.v.endAt.localeCompare(b.v.endAt))
    .slice(0, STRIP_SIZE - platformPicks.length);
  const vouchers = [...platformPicks, ...shopPicks];
  if (!loading && vouchers.length === 0) return null;

  const four = !loading && vouchers.length === 4;
  return (
    <div className="rounded-2xl bg-card p-4 md:p-5">
      <h2 className="mb-3.5 flex items-center gap-2.5 text-base font-bold tracking-tight text-charcoal">
        <span aria-hidden className="h-[3px] w-5 shrink-0 rounded-full bg-navy" />
        {title ?? 'Mã giảm giá'}
      </h2>
      {/* Điện thoại: một hàng cuộn ngang như Shopee; từ màn vừa trở lên thành lưới */}
      <div
        className={cn(
          '-mx-4 flex snap-x gap-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden',
          '[&>*]:w-[85%] [&>*]:shrink-0 [&>*]:snap-start sm:[&>*]:w-auto',
          four ? 'xl:grid-cols-4' : 'lg:grid-cols-3',
        )}
      >
        {loading
          ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
          : vouchers.map(({ v, shop }) => <VoucherCard key={v.id} v={v} shop={shop} />)}
      </div>
    </div>
  );
}

/** Hàng dưới đầu trang: khối mã giảm giá (2 banner nhỏ đã lên cột phải của đầu trang) */
export function HomePromos({ title }: { title: string | null }) {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-4">
      <VoucherStrip title={title} />
    </section>
  );
}
