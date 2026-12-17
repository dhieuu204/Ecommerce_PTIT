import {
  IconBoltFilled,
  IconChevronLeft,
  IconChevronRight,
  IconFlameFilled,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { discountPercent } from '@/components/catalog/product-card';
import { Skeleton } from '@/components/ui/skeleton';
import { API, api } from '@/lib/api';
import type { FlashSaleCard, FlashSlot } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';

/*
 * Flash Sale trang chủ (FLS-03), giao diện chuyển từ FlashSale của web cũ của chủ đồ án (repo dhieuu204/thayvinh,
 * front-end/haha/src/components/FlashSale): khung trắng viền mảnh, chữ Flash Sale, "Kết thúc trong" có ô giờ /
 * phút / giây, hàng thẻ cuộn ngang có nút ‹ ›, thanh suất đã bán chạy bằng motion.
 *
 * Dữ liệu thật: khung giờ từ GET /flash-sales/slots (giờ cố định mỗi ngày, cấu hình ở máy chủ), sản phẩm của
 * khung từ GET /flash-sales?startAt= với giá Flash, số suất, số đã bán do shop đăng ký (docs/phan-tich/16).
 */

/** Số tab: khung đang diễn ra + các khung kế tiếp có hàng */
const TAB_COUNT = 4;
/** Số thẻ mỗi khung */
const SLOT_SIZE = 20;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Giờ Việt Nam lệch UTC +7 (không đổi giờ theo mùa) */
const VN_OFFSET_MS = 7 * HOUR_MS;

const hhmm = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Ngày theo giờ Việt Nam để so "hôm nay / ngày mai" */
const vnDay = (t: number) => Math.floor((t + VN_OFFSET_MS) / DAY_MS);

/** Đồng hồ chạy từng giây */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** Một ô thời gian: số trắng trên nền than, chữ nhỏ bên dưới */
function TimeUnit({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-charcoal px-1.5 text-[15px] font-bold text-white tabular-nums">
        {value}
      </span>
      <span className="text-[9px] font-medium tracking-wide text-ink/50 uppercase">{label}</span>
    </div>
  );
}

function Colon() {
  return <span className="mb-3.5 text-[13px] font-bold text-ink/45">:</span>;
}

/** Đếm ngược tới mốc `to` */
function Countdown({ now, to, label }: { now: number; to: number; label: string }) {
  const left = Math.max(0, Math.floor((to - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-[10px] font-semibold tracking-widest text-ink/50 uppercase">
        {label}
      </span>
      <div className="flex items-end gap-1" role="timer" aria-label={label}>
        <TimeUnit value={pad(Math.floor(left / 3600))} label="giờ" />
        <Colon />
        <TimeUnit value={pad(Math.floor((left % 3600) / 60))} label="phút" />
        <Colon />
        <TimeUnit value={pad(left % 60)} label="giây" />
      </div>
    </div>
  );
}

/** Logo Flash Sale (ảnh minh họa cho bản demo đồ án); ảnh lỗi thì hiện chữ "FLASH ⚡ SALE" dựng bằng màu của sàn */
function FlashSaleTitle() {
  const [broken, setBroken] = useState(false);
  if (!broken) {
    return (
      <h2 className="leading-none">
        <img
          src="/home/flash-sale.webp"
          alt="Flash Sale"
          width={948}
          height={198}
          className="h-12 w-auto object-contain select-none md:h-16"
          draggable={false}
          onError={() => setBroken(true)}
        />
      </h2>
    );
  }
  return (
    <h2 className="flex items-center text-[1.625rem] leading-none font-extrabold tracking-tight uppercase italic select-none">
      <span className="bg-gradient-to-r from-header-from to-header-to bg-clip-text pr-0.5 text-transparent">
        Flash
      </span>
      <IconBoltFilled aria-hidden className="mx-0.5 size-7 text-champagne" />
      <span className="bg-gradient-to-r from-header-to to-champagne bg-clip-text pr-1 text-transparent">
        Sale
      </span>
    </h2>
  );
}

/** Tab khung giờ: giờ bắt đầu - kết thúc và trạng thái; tab đang chọn có gạch chân vàng cam trượt theo */
function SlotTab({
  slot,
  live,
  active,
  now,
  onSelect,
}: {
  slot: FlashSlot;
  live: boolean;
  active: boolean;
  now: number;
  onSelect: () => void;
}) {
  const tomorrow = vnDay(Date.parse(slot.startAt)) > vnDay(now);
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        'relative flex shrink-0 flex-col items-center px-4 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none md:px-5',
        active ? 'text-charcoal' : 'text-ink/50 hover:text-charcoal',
      )}
    >
      <span className="text-sm font-bold tabular-nums">
        {hhmm.format(new Date(slot.startAt))} - {hhmm.format(new Date(slot.endAt))}
      </span>
      <span className={cn('text-xs font-medium', live && 'text-navy')}>
        {live ? 'Đang diễn ra' : tomorrow ? 'Ngày mai' : 'Sắp diễn ra'}
      </span>
      {active && (
        <motion.span
          layoutId="flash-slot-underline"
          className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-champagne"
          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        />
      )}
    </button>
  );
}

/** Chữ trên thanh suất của thẻ đang bán */
function stockText(quantity: number, sold: number): string {
  const left = quantity - sold;
  if (left <= 0) return 'Đã hết suất';
  if (left <= Math.max(2, quantity * 0.2)) return `Chỉ còn ${left} suất`;
  return `Đã bán ${sold}/${quantity}`;
}

/**
 * Thẻ sản phẩm Flash Sale: ô ảnh nền xám nhạt có nhãn -%, tên 2 dòng, giá Flash cam + giá gạch ngang, thanh suất
 * "Đã bán N/M" (chạy ra khi cuộn tới). Khung sắp diễn ra: thanh ghi giờ mở bán và số suất.
 */
function FlashCard({
  product: p,
  opensAt,
}: {
  product: FlashSaleCard;
  /** Có khi khung chưa bắt đầu: "12:00" */
  opensAt?: string;
}) {
  const { flashPrice, originalPrice, quantity, sold } = p.flashSale;
  const pct = discountPercent(flashPrice, originalPrice);
  const soldOut = sold >= quantity;
  const fill = quantity > 0 ? Math.min(1, sold / quantity) : 0;
  return (
    <Link
      to={`/san-pham/${p.id}`}
      className="group flex w-[180px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-card shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(0,0,0,0.12)] focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none"
    >
      <div className="relative flex h-[155px] items-center justify-center bg-page p-4">
        {p.image && (
          <img
            src={p.image}
            alt={p.name}
            loading="lazy"
            decoding="async"
            className={cn(
              'max-h-[125px] w-auto object-contain mix-blend-multiply transition-transform duration-500 group-hover:scale-105',
              soldOut && !opensAt && 'opacity-50',
            )}
          />
        )}
        {pct > 0 && (
          <span className="absolute top-2 right-2 rounded-md bg-navy px-1.5 py-0.5 text-[11px] font-bold text-white">
            -{pct}%
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-3 pt-2 pb-3">
        <p className="line-clamp-2 min-h-[2.0625rem] text-xs leading-snug font-medium text-charcoal">
          {p.name}
        </p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="text-sm font-bold text-navy">{formatMoney(flashPrice)}</span>
          {pct > 0 && (
            <span className="text-[11px] text-ink/50 line-through">
              {formatMoney(originalPrice)}
            </span>
          )}
        </div>

        {/* Thanh suất: chữ nằm giữa thanh */}
        <div className="mt-auto pt-2.5">
          <div className="relative h-5 overflow-hidden rounded-full bg-mist">
            {!opensAt && (
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-navy-600 to-champagne"
                initial={{ width: 0 }}
                whileInView={{ width: `${Math.round(Math.max(fill, 0.06) * 100)}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
              />
            )}
            <div className="absolute inset-0 flex items-center justify-center gap-1">
              {!opensAt && !soldOut && <IconFlameFilled className="size-[11px] text-navy" />}
              <span className="text-[10px] font-semibold text-charcoal">
                {opensAt ? `Mở bán lúc ${opensAt} · ${quantity} suất` : stockText(quantity, sold)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Nút ‹ › tròn trắng hai bên hàng thẻ, rê chuột thì tô vàng cam */
function CarouselArrow({ left, onClick }: { left?: boolean; onClick: () => void }) {
  const Icon = left ? IconChevronLeft : IconChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={left ? 'Trước' : 'Sau'}
      className={cn(
        'absolute top-1/2 z-10 hidden size-9 -translate-y-6 items-center justify-center rounded-full border border-black/[0.08] bg-card text-charcoal shadow-md transition-all duration-200 hover:border-champagne hover:bg-champagne hover:text-white focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none active:scale-90 md:flex',
        left ? '-left-4' : '-right-4',
      )}
    >
      <Icon className="size-3.5 [stroke-width:2.5]" />
    </button>
  );
}

export function FlashSaleSection() {
  const now = useNow();
  const qc = useQueryClient();
  const slots = useQuery({
    queryKey: ['flash', 'slots'],
    queryFn: () => api<FlashSlot[]>(`${API.market}/flash-sales/slots`),
    refetchInterval: 60_000,
  });
  // Khung đang chạy và các khung sắp tới có hàng
  const all = slots.data ?? [];
  const tabs = [
    ...all.filter((s) => s.running),
    ...all.filter((s) => !s.running && s.productCount > 0),
  ].slice(0, TAB_COUNT);
  // Khung đang chọn; null = khung có hàng đầu tiên (đang diễn ra nếu có hàng)
  const [picked, setPicked] = useState<string | null>(null);
  const slot =
    tabs.find((s) => s.startAt === picked) ?? tabs.find((s) => s.productCount > 0) ?? tabs[0];
  const live = !!slot?.running;

  // Hết giờ khung đang chạy: tải lại khung và sản phẩm (mỗi lần hết khung một lần)
  const liveEnd = all.find((s) => s.running)?.endAt;
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (liveEnd && now >= Date.parse(liveEnd) && handled.current !== liveEnd) {
      handled.current = liveEnd;
      setPicked(null);
      void qc.invalidateQueries({ queryKey: ['flash'] });
    }
  }, [now, liveEnd, qc]);

  const items = useQuery({
    queryKey: ['flash', 'items', slot?.startAt],
    queryFn: () =>
      api<Page<FlashSaleCard>>(`${API.market}/flash-sales`, {
        query: { startAt: slot!.startAt, pageSize: SLOT_SIZE },
      }),
    enabled: !!slot,
    refetchInterval: live ? 60_000 : false,
  });

  const trackRef = useRef<HTMLDivElement>(null);
  const scroll = useCallback((dir: number) => {
    trackRef.current?.scrollBy({ left: dir * 400, behavior: 'smooth' });
  }, []);

  // Lỗi tải hoặc không khung nào có hàng: ẩn cả khối
  if (slots.isError || (slots.isSuccess && !tabs.some((s) => s.productCount > 0))) return null;
  const loading = slots.isPending || items.isPending;
  const products = items.data?.items ?? [];

  return (
    <MotionConfig reducedMotion="user">
      <section className="mx-auto max-w-7xl px-4 pt-8 md:pt-10">
        <div className="relative overflow-hidden rounded-2xl border border-black/[0.06] bg-card px-4 py-4 shadow-[0_4px_20px_rgba(0,0,0,0.05)] md:px-6">
          {/* Đầu khối: chữ Flash Sale | đồng hồ | các khung giờ */}
          <div className="mt-1 mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <FlashSaleTitle />
            {slot && (
              <>
                <div className="h-7 w-px bg-black/[0.08]" />
                <Countdown
                  now={now}
                  to={Date.parse(live ? slot.endAt : slot.startAt)}
                  label={live ? 'Kết thúc trong' : 'Bắt đầu sau'}
                />
              </>
            )}
            <div
              role="tablist"
              aria-label="Khung giờ Flash Sale"
              className="-mx-4 flex w-[calc(100%+2rem)] overflow-x-auto border-b border-black/[0.06] px-4 [scrollbar-width:none] lg:mx-0 lg:ml-auto lg:w-auto lg:border-0 lg:px-0 [&::-webkit-scrollbar]:hidden"
            >
              {tabs.map((s) => (
                <SlotTab
                  key={s.startAt}
                  slot={s}
                  live={s.running}
                  active={s.startAt === slot?.startAt}
                  now={now}
                  onSelect={() => setPicked(s.startAt)}
                />
              ))}
            </div>
          </div>

          {/* Hàng thẻ cuộn ngang; đổi khung thì trượt mờ sang nhóm mới */}
          <div className="relative px-1">
            <CarouselArrow left onClick={() => scroll(-1)} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={slot?.startAt ?? 'loading'}
                ref={trackRef}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {loading ? (
                  Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-[290px] w-[180px] shrink-0 rounded-2xl" />
                  ))
                ) : products.length ? (
                  products.map((p) => (
                    <FlashCard
                      key={p.id}
                      product={p}
                      opensAt={live || !slot ? undefined : hhmm.format(new Date(slot.startAt))}
                    />
                  ))
                ) : (
                  <p className="w-full py-10 text-center text-sm text-ink/55">
                    Khung giờ này chưa có sản phẩm, bạn xem các khung sắp diễn ra nhé.
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
            <CarouselArrow onClick={() => scroll(1)} />
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
