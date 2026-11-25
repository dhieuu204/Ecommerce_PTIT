import { IconRosetteDiscountCheckFilled } from '@tabler/icons-react';
import { cn } from '@/lib/utils';

/** Giải thích nhãn cho người xem khi rê chuột */
export const OFFICIAL_HINT = 'Shop bán hàng chính hãng, đã được sàn xác minh';

/**
 * Nhãn "Chính hãng" (SHP-05) của shop do admin gắn: ô cam chữ trắng. `sm` đặt trước tên sản phẩm, cạnh tên shop
 * trong thẻ; `md` ở đầu trang shop và trang quản trị.
 */
export function OfficialBadge({
  size = 'sm',
  className,
}: {
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <span
      title={OFFICIAL_HINT}
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-navy font-bold whitespace-nowrap text-white',
        size === 'sm' ? 'px-1.5 py-px text-[10px] leading-4' : 'px-2 py-0.5 text-xs',
        className,
      )}
    >
      <IconRosetteDiscountCheckFilled className={size === 'sm' ? 'size-3' : 'size-3.5'} />
      Chính hãng
    </span>
  );
}
