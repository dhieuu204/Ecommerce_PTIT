/**
 * Nơi gửi hàng của shop: tỉnh/thành ở cuối địa chỉ lấy hàng ("..., Quận 1, Hồ Chí Minh" → "TP.HCM").
 * Chưa có địa chỉ thì null.
 */
export function shopLocation(pickupAddress: string | null): string | null {
  const last = pickupAddress?.split(',').pop()?.trim();
  if (!last) return null;
  return locationLabel(provinceOf(last));
}

/** Bỏ tiền tố "Thành phố", "Tỉnh", "TP." của tên tỉnh/thành */
export function provinceOf(name: string): string {
  return name.trim().replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, '');
}

/** Tên tỉnh/thành → nhãn hiển thị (Hồ Chí Minh ghi gọn "TP.HCM") */
export function locationLabel(province: string): string {
  return province === 'Hồ Chí Minh' ? 'TP.HCM' : province;
}

/** Ngược lại: nhãn nơi bán người dùng chọn → tên tỉnh/thành để so trong SQL */
export function provinceOfLabel(label: string): string {
  return label === 'TP.HCM' ? 'Hồ Chí Minh' : provinceOf(label);
}
