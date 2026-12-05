/** Chép từ apps/web/src/lib/price-range.ts: mức giá lọc nhanh và cách đọc */
import type { PriceRange } from './catalog-types';

/** Dùng cho danh mục chưa đặt mức giá lọc và trang tìm kiếm không chọn danh mục */
export const DEFAULT_PRICE_RANGES: PriceRange[] = [
  { max: 1_000_000 },
  { min: 1_000_000, max: 5_000_000 },
  { min: 5_000_000, max: 15_000_000 },
  { min: 15_000_000 },
];

const num = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const millions = (n: number) => n >= 1_000_000;

function money(n: number): string {
  if (millions(n)) return `${num(n / 1_000_000)} triệu`;
  return n >= 1000 && n % 1000 === 0 ? `${num(n / 1000)} nghìn` : `${num(n)}đ`;
}

/** "Dưới 5 triệu", "5–10 triệu", "300–500 nghìn", "500 nghìn–1 triệu", "Trên 30 triệu" */
export function priceRangeLabel({ min, max }: PriceRange): string {
  if (min === undefined) return max === undefined ? 'Mọi giá' : `Dưới ${money(max)}`;
  if (max === undefined) return `Trên ${money(min)}`;
  if (millions(min) && millions(max)) return `${num(min / 1_000_000)}–${money(max)}`;
  const thousand = (n: number) => n >= 1000 && n < 1_000_000 && n % 1000 === 0;
  if (thousand(min) && thousand(max)) return `${num(min / 1000)}–${money(max)}`;
  return `${money(min)}–${money(max)}`;
}
