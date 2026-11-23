/**
 * Nhận ra cùng một sản phẩm do nhiều shop bán. Sàn chưa có bảng "sản phẩm chuẩn" nên so theo tên: bỏ phần shop
 * tự thêm (nhãn trong ngoặc vuông, "chính hãng", "bảo hành...", "cũ đẹp 99%"), phần còn lại phải giống hệt.
 * So chặt để "iPhone 17 Pro" không bị coi là "iPhone 17 Pro Max". Chỉ so trong cùng danh mục.
 */

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Tên ghi hàng đã qua sử dụng: có chữ "cũ" (đúng dấu, để không nhầm "củ", "cụ"), "like new"... */
export function isUsedListing(name: string): boolean {
  return /(^|[\s([])(cũ|like new|đã qua sử dụng)(?=$|[\s)\],.])/u.test(
    name.normalize('NFC').toLowerCase(),
  );
}

/** Khóa so sánh của tên sản phẩm; rỗng khi tên không còn gì để so */
export function sameProductKey(name: string): string {
  const core = fold(name)
    // Nhãn đầu tên: [Chính hãng VN/A]
    .replace(/\[[^\]]*\]/g, ' ')
    // Đuôi quảng cáo sau dấu gạch: "- Chính hãng, đổi mới 30 ngày", "| Bảo hành 12 tháng"
    .replace(
      /\s[-|–]\s*(hang |chinh hang|nguyen seal|bao hanh|doi moi|gia tot|freeship|mien phi).*$/,
      ' ',
    )
    .replace(/(^|\s)(cu dep|cu|like new|da qua su dung)(\s+\d{2,3}\s*%)?(?=\s|$)/g, ' ')
    .replace(/(^|\s)chinh hang(?=\s|$)/g, ' ')
    .replace(/^\s*(dien thoai|may tinh bang)\s+/, '');
  return core
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ');
}

interface Listing {
  id: string;
  name: string;
  minPrice: number;
  inStock: boolean;
}

export type ComparedListing<T> = T & {
  /** Hàng đã qua sử dụng */
  used: boolean;
  /** Sản phẩm đang xem */
  current: boolean;
  /** Rẻ nhất trong nhóm hàng mới (không có hàng mới thì trong nhóm hàng cũ) và còn hàng */
  bestPrice: boolean;
};

/**
 * Xếp các shop để so giá: hàng mới trước hàng cũ, trong mỗi nhóm còn hàng trước rồi rẻ trước.
 * Nhãn "giá tốt nhất" chỉ so hàng cùng tình trạng (máy cũ rẻ hơn máy mới là đương nhiên), cần ít nhất 2 shop.
 */
export function compareListings<T extends Listing>(
  items: T[],
  currentId: string,
): Array<ComparedListing<T>> {
  const rows = items
    .map((p) => ({ ...p, used: isUsedListing(p.name), current: p.id === currentId }))
    .sort(
      (a, b) =>
        Number(a.used) - Number(b.used) ||
        Number(b.inStock) - Number(a.inStock) ||
        a.minPrice - b.minPrice ||
        a.id.localeCompare(b.id),
    );
  const fresh = rows.filter((r) => !r.used);
  const group = (fresh.length ? fresh : rows).filter((r) => r.inStock);
  const best = group.length >= 2 ? Math.min(...group.map((r) => r.minPrice)) : null;
  return rows.map((r) => ({
    ...r,
    bestPrice: best !== null && r.inStock && r.minPrice === best && group.includes(r),
  }));
}
