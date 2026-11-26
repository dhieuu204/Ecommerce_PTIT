import { IconBoltFilled, IconClockHour4 } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { LineFlash, ProductFlashSale } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';

const hhmm = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dayOf = (t: number) => Math.floor((t + 7 * 3_600_000) / 86_400_000);

/**
 * Giá đang bán của phân loại: giá Flash khi khung đang chạy, phân loại có đăng ký và còn suất (FLS-03).
 * Giá gạch ngang lúc Flash là giá gốc (nếu có) hoặc giá bán thường, như giỏ hàng tính.
 */
export function effectivePrice(
  variant: { id: string; price: number; originalPrice: number | null },
  flash: ProductFlashSale | null,
): { price: number; originalPrice: number | null; flash: boolean } {
  const f = flash?.running ? flash.variants.find((v) => v.variantId === variant.id) : undefined;
  if (f && f.remaining > 0 && f.flashPrice < variant.price) {
    return {
      price: f.flashPrice,
      originalPrice: variant.originalPrice ?? variant.price,
      flash: true,
    };
  }
  return { price: variant.price, originalPrice: variant.originalPrice, flash: false };
}

/** Đồng hồ chạy từng giây */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');
function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/**
 * Dải Flash Sale ở trang sản phẩm: đang chạy thì đếm ngược tới lúc kết thúc và số suất còn lại của phân loại
 * đang chọn; sắp tới thì giờ mở bán và giá Flash thấp nhất. Hết giờ (bắt đầu hoặc kết thúc) thì tải lại
 * trang sản phẩm để giá đổi theo.
 */
export function FlashStrip({
  productId,
  flash,
  variantId,
}: {
  productId: string;
  flash: ProductFlashSale;
  variantId: string;
}) {
  const now = useNow();
  const qc = useQueryClient();
  const target = Date.parse(flash.running ? flash.endAt : flash.startAt);
  const reloaded = useRef(false);
  useEffect(() => {
    if (now >= target && !reloaded.current) {
      reloaded.current = true;
      void qc.invalidateQueries({ queryKey: ['product', productId] });
    }
  }, [now, target, productId, qc]);

  const mine = flash.variants.find((v) => v.variantId === variantId);
  const from = Math.min(...flash.variants.map((v) => v.flashPrice));
  const start = Date.parse(flash.startAt);
  const when =
    dayOf(start) === dayOf(now)
      ? `${hhmm.format(start)} hôm nay`
      : dayOf(start) === dayOf(now) + 1
        ? `${hhmm.format(start)} ngày mai`
        : hhmm.format(start);

  return (
    <div className="mt-5 overflow-hidden rounded-2xl ring-1 ring-navy/15">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-gradient-to-r from-header-from to-header-to px-4 py-2.5 text-white">
        <span className="inline-flex items-center gap-1 text-[15px] font-extrabold tracking-tight uppercase italic">
          Flash
          <IconBoltFilled aria-hidden className="size-4 text-champagne" />
          Sale
        </span>
        {flash.running ? (
          <span className="inline-flex items-center gap-1.5 text-sm" role="timer">
            <IconClockHour4 className="size-4" />
            Kết thúc trong <b className="font-bold tabular-nums">{clock(target - now)}</b>
          </span>
        ) : (
          <span className="text-sm">
            Mở bán lúc <b className="font-bold">{when}</b>
          </span>
        )}
      </div>
      <p className="bg-champagne-50 px-4 py-2 text-xs text-ink/70">
        {flash.running ? (
          mine ? (
            mine.remaining > 0 ? (
              <>
                Còn <b className="font-semibold text-navy">{mine.remaining}</b>/{mine.quantity} suất
                giá Flash · Mỗi khách tối đa {flash.perUserLimit} sản phẩm
              </>
            ) : (
              'Phân loại này đã hết suất Flash Sale, đang bán giá thường.'
            )
          ) : (
            'Phân loại đang chọn không có giá Flash Sale, chọn phân loại khác để mua giá Flash.'
          )
        ) : (
          <>
            Giá Flash chỉ từ <b className="font-semibold text-navy">{formatMoney(from)}</b> · Mỗi
            khách tối đa {flash.perUserLimit} sản phẩm
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Nhãn của một dòng giỏ/đặt hàng (FLS-02): "Flash Sale" khi đang tính giá Flash; phân loại đang Flash Sale mà
 * dòng tính giá thường thì ghi lý do (vượt suất, vượt giới hạn mỗi người).
 */
export function FlashLineTag({ flash }: { flash: LineFlash | null }) {
  if (!flash) return null;
  if (flash.itemId) {
    return (
      <span className="inline-flex w-fit items-center gap-0.5 rounded-md bg-gradient-to-r from-header-from to-header-to px-1.5 py-px text-[11px] font-bold text-white">
        <IconBoltFilled aria-hidden className="size-3 text-champagne" />
        Flash Sale
      </span>
    );
  }
  return <p className="text-xs text-amber-700">{flash.note}</p>;
}
