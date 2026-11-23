/**
 * Nơi gửi hàng của shop: tỉnh/thành ở cuối địa chỉ lấy hàng ("..., Quận 1, Hồ Chí Minh" → "TP.HCM").
 * Chưa có địa chỉ thì null.
 */
export function shopLocation(pickupAddress: string | null): string | null {
  const last = pickupAddress?.split(',').pop()?.trim();
  if (!last) return null;
  const name = last.replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, '');
  return name === 'Hồ Chí Minh' ? 'TP.HCM' : name;
}
