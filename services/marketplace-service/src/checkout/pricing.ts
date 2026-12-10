/**
 * Phép tính tiền của checkout (ORD-01, VCH-02, VCH-03). Hàm thuần (không đọc database) để test đủ trường hợp.
 * Tiền là số nguyên đồng; mọi phép chia làm tròn xuống, phần dư dồn vào phần lớn nhất.
 */

export interface VoucherRule {
  discountType: 'AMOUNT' | 'PERCENT' | 'SHIPPING';
  /** AMOUNT: số đồng; PERCENT: số %; SHIPPING: giảm phí ship tối đa (đồng) */
  value: number;
  /** Chỉ với PERCENT */
  maxDiscount: number | null;
  minOrder: number;
}

/**
 * Số tiền voucher giảm trên một khoản `base` (tiền hàng của shop, hoặc tổng tiền hàng sau voucher shop
 * với voucher sàn). Chưa đạt đơn tối thiểu thì 0. Không bao giờ giảm quá `base`.
 */
export function voucherDiscount(v: VoucherRule, base: number): number {
  // Mã miễn phí vận chuyển không giảm tiền hàng (tính ở shippingVoucherDiscount)
  if (v.discountType === 'SHIPPING') return 0;
  if (base <= 0 || base < v.minOrder) return 0;
  const raw =
    v.discountType === 'AMOUNT'
      ? v.value
      : Math.min(Math.floor((base * v.value) / 100), v.maxDiscount ?? Number.MAX_SAFE_INTEGER);
  return Math.max(0, Math.min(raw, base));
}

/**
 * Số tiền mã miễn phí vận chuyển giảm (VCH-04): tối đa `value` đồng và không quá tổng phí ship `fee`.
 * Đơn tối thiểu tính trên `base` = tổng tiền hàng sau voucher shop (như voucher sàn). Chưa đạt thì 0.
 */
export function shippingVoucherDiscount(v: VoucherRule, base: number, fee: number): number {
  if (v.discountType !== 'SHIPPING' || base < v.minOrder) return 0;
  return Math.max(0, Math.min(v.value, fee));
}

/**
 * Chia `total` theo tỉ lệ `weights` (FLOW-02 quyết định 4): mỗi phần làm tròn xuống tới đồng,
 * phần dư cộng vào phần có trọng số lớn nhất (bằng nhau thì phần đứng trước).
 * Tổng các phần luôn đúng bằng `total`. Mọi trọng số bằng 0 thì dồn hết vào phần đầu.
 */
export function splitByWeight(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  const rest = total - parts.reduce((a, b) => a + b, 0);
  let largest = 0;
  weights.forEach((w, i) => {
    if (w > weights[largest]!) largest = i;
  });
  parts[largest]! += rest;
  return parts;
}

export interface ShopAmounts {
  subtotal: number;
  shopDiscount: number;
  shippingFee: number;
  /** Phần mã miễn phí vận chuyển của đơn con (VCH-04), mặc định 0 */
  shippingDiscount?: number;
  /** Phần phí ship shop chịu (SHP-10), mặc định 0 */
  shopShippingDiscount?: number;
}

/** Phí ship người mua thực trả của đơn con: trừ phần shop chịu (SHP-10) và phần mã miễn phí vận chuyển (VCH-04) */
export function buyerShippingFee(so: {
  shippingFee: number;
  shopShippingDiscount: number;
  shippingDiscount: number;
}): number {
  return so.shippingFee - so.shopShippingDiscount - so.shippingDiscount;
}

/** Số GHN thu hộ của đơn con: đơn COD thu đúng số người mua phải trả cho đơn con, đơn trả trước thu 0 */
export function codAmount(so: { total: number }, paymentMethod: string): number {
  return paymentMethod === 'COD' ? so.total : 0;
}

/**
 * Tiền hàng, phí ship và các khoản giảm của cả đơn tổng: cộng từ các đơn con (đơn tổng không lưu riêng các số
 * này; voucher sàn và mã miễn phí vận chuyển đã được chia hết vào các đơn con lúc đặt).
 */
export function orderAmounts(
  shopOrders: Array<{
    subtotal: number;
    shippingFee: number;
    platformDiscount: number;
    shippingDiscount: number;
  }>,
): { subtotal: number; shippingFee: number; platformDiscount: number; shippingDiscount: number } {
  return shopOrders.reduce(
    (a, so) => ({
      subtotal: a.subtotal + so.subtotal,
      shippingFee: a.shippingFee + so.shippingFee,
      platformDiscount: a.platformDiscount + so.platformDiscount,
      shippingDiscount: a.shippingDiscount + so.shippingDiscount,
    }),
    { subtotal: 0, shippingFee: 0, platformDiscount: 0, shippingDiscount: 0 },
  );
}

export interface ShopTotals extends ShopAmounts {
  platformDiscount: number;
  /** Buyer trả = subtotal - shopDiscount - platformDiscount + shippingFee - shopShippingDiscount - shippingDiscount */
  total: number;
}

/**
 * Áp voucher sàn lên các đơn con: giảm trên tổng tiền hàng sau voucher shop rồi chia theo tỉ lệ
 * tiền hàng sau voucher shop của từng đơn con. Phí ship không được giảm.
 */
export function applyPlatformVoucher(
  shops: ShopAmounts[],
  platformDiscount: number,
): { shops: ShopTotals[]; total: number } {
  const bases = shops.map((s) => s.subtotal - s.shopDiscount);
  const parts = splitByWeight(platformDiscount, bases);
  const result = shops.map((s, i) => {
    const pd = parts[i]!;
    return {
      ...s,
      platformDiscount: pd,
      total:
        s.subtotal -
        s.shopDiscount -
        pd +
        s.shippingFee -
        (s.shopShippingDiscount ?? 0) -
        (s.shippingDiscount ?? 0),
    };
  });
  return { shops: result, total: result.reduce((a, s) => a + s.total, 0) };
}

/**
 * Chia phần giảm phí ship của mã miễn phí vận chuyển (VCH-04) cho các đơn con theo tỉ lệ phí ship, làm tròn
 * xuống, phần dư vào đơn con phí lớn nhất; không đơn con nào được giảm quá phí ship của chính nó (phần vượt
 * chuyển sang đơn con còn chỗ). `discount` không lớn hơn tổng phí ship.
 */
export function splitShippingDiscount(discount: number, fees: number[]): number[] {
  const parts = splitByWeight(discount, fees).map((p, i) => Math.min(p, fees[i]!));
  let left = discount - parts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < parts.length && left > 0; i++) {
    const room = fees[i]! - parts[i]!;
    const add = Math.min(room, left);
    parts[i]! += add;
    left -= add;
  }
  return parts;
}

/** Phần giảm giá (voucher shop + phần voucher sàn) chia về từng dòng hàng theo thành tiền của dòng */
export function itemDiscounts(lineTotals: number[], discount: number): number[] {
  return splitByWeight(discount, lineTotals);
}
