/** Chép từ apps/web/src/lib/brand-filter.ts */
/**
 * Bộ lọc hãng chọn được nhiều hãng (Test 3, DM-01): tham số `brand` trên đường dẫn là các mã hãng cách nhau bởi
 * dấu phẩy, ví dụ `?brand=samsung,xiaomi`. API nhận đúng dạng này.
 */

/** Các hãng đang chọn */
export function readBrands(raw: string | null | undefined): string[] {
  return raw ? [...new Set(raw.split(',').filter(Boolean))] : [];
}

/** Bấm một hãng: chưa chọn thì thêm, đang chọn thì bỏ. Không còn hãng nào thì trả undefined (bỏ tham số). */
export function toggleBrand(raw: string | null | undefined, slug: string): string | undefined {
  const list = readBrands(raw);
  const next = list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
  return next.length ? next.join(',') : undefined;
}
