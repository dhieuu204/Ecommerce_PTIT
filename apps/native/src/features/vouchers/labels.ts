/** Nhãn, cách hiện mức giảm và giới hạn nhập của voucher (dùng chung voucher shop và voucher sàn) */
import type { Tone } from '@/components/ui';
import type { Voucher, VoucherState } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';

/** "Giảm 500.000đ" hoặc "Giảm 10% tối đa 300.000đ" */
export function discountText(v: Pick<Voucher, 'discountType' | 'value' | 'maxDiscount'>): string {
  if (v.discountType === 'SHIPPING') return `Giảm phí vận chuyển tối đa ${formatMoney(v.value)}`;
  if (v.discountType === 'AMOUNT') return `Giảm ${formatMoney(v.value)}`;
  return `Giảm ${v.value}%${v.maxDiscount ? ` tối đa ${formatMoney(v.maxDiscount)}` : ''}`;
}

/** Chữ to trên cuống vé: "500K", "1,5TR", "10%" */
export function discountShort(v: Pick<Voucher, 'discountType' | 'value'>): string {
  if (v.discountType === 'PERCENT') return `${v.value}%`;
  const short = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
  if (v.value >= 1_000_000) return `${short(v.value / 1_000_000)}TR`;
  if (v.value >= 1_000) return `${short(v.value / 1_000)}K`;
  return formatMoney(v.value);
}

export const minOrderText = (minOrder: number) =>
  minOrder > 0 ? `Đơn từ ${formatMoney(minOrder)}` : 'Mọi đơn hàng';

export const VOUCHER_STATE: Record<VoucherState, { label: string; tone: Tone }> = {
  RUNNING: { label: 'Đang diễn ra', tone: 'success' },
  UPCOMING: { label: 'Sắp diễn ra', tone: 'info' },
  ENDED: { label: 'Đã kết thúc', tone: 'neutral' },
};

/** Giới hạn nhập của form voucher (khớp VoucherDto của marketplace-service) */
export const VOUCHER_LIMITS = {
  codeMin: 4,
  codeMax: 20,
  nameMin: 3,
  nameMax: 100,
  amountMin: 1_000,
  percentMax: 90,
  maxDiscountMin: 1_000,
  money: 1_000_000_000,
  quantityMax: 1_000_000,
};

/** Tab trạng thái của danh sách voucher */
export type VoucherTab = VoucherState | 'ALL';
export const VOUCHER_TABS: Array<{ value: VoucherTab; label: string }> = [
  { value: 'RUNNING', label: 'Đang diễn ra' },
  { value: 'UPCOMING', label: 'Sắp diễn ra' },
  { value: 'ENDED', label: 'Đã kết thúc' },
  { value: 'ALL', label: 'Tất cả' },
];
