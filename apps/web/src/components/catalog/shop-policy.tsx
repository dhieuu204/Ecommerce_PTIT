import { IconPlayerPause, IconTruckDelivery } from '@tabler/icons-react';
import type { FreeShipView, VacationView } from '@/lib/catalog-types';
import { formatDate, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Báo shop đang tạm nghỉ, kèm lời nhắn và ngày mở lại (SHP-09) */
export function VacationNotice({
  vacation,
  className,
}: {
  vacation: VacationView | null;
  className?: string;
}) {
  if (!vacation) return null;
  return (
    <div
      className={cn(
        'flex gap-2.5 rounded-xl bg-champagne-50 px-4 py-3 text-sm text-charcoal ring-1 ring-champagne/40',
        className,
      )}
      role="status"
    >
      <IconPlayerPause className="mt-0.5 size-4 shrink-0 text-champagne-600" />
      <div>
        <b className="font-semibold">
          Shop đang tạm nghỉ
          {vacation.until && `, bán lại từ ${formatDate(vacation.until)}`}.
        </b>{' '}
        {vacation.note ?? 'Bạn vẫn xem hàng và nhắn tin được.'}
      </div>
    </div>
  );
}

/** "Miễn phí vận chuyển đơn từ 300.000đ, tối đa 30.000đ" (SHP-10) */
export function freeShipText(f: FreeShipView): string {
  const from = f.minOrder > 0 ? ` đơn từ ${formatMoney(f.minOrder)}` : '';
  return `Miễn phí vận chuyển${from}${f.max === null ? '' : `, tối đa ${formatMoney(f.max)}`}`;
}

export function FreeShipLine({
  freeShip,
  className,
}: {
  freeShip: FreeShipView | null;
  className?: string;
}) {
  if (!freeShip) return null;
  return (
    <p className={cn('flex items-center gap-1.5 text-[13px] text-ship', className)}>
      <IconTruckDelivery className="size-4 shrink-0 [stroke-width:1.75]" />
      {freeShipText(freeShip)}
    </p>
  );
}
