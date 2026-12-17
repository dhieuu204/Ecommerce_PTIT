import { isUsedListing, sameProductKey } from '../same-product';
import { shopLocation } from '../shop-location';
import { foldText, words, type Condition, type ParsedQuery, type TermGroup } from './parse-query';

/** Dữ liệu một sản phẩm để lọc và chấm điểm */
export interface SearchRow {
  id: string;
  shopId: string;
  name: string;
  minPrice: number;
  soldCount: number;
  ratingCount: number;
  ratingTotal: number;
  createdAt: Date;
  /** Thương hiệu đang dùng của sản phẩm (CAT-05) */
  brand: { slug: string; name: string } | null;
  category: { slug: string; parent: { slug: string } | null };
  shop: {
    pickupAddress: string | null;
    ratingCount: number;
    ratingTotal: number;
    official: boolean;
  };
  variants: Array<{
    option1Value: string;
    option2Value: string;
    price: number;
    stock: number;
    reserved: number;
  }>;
}

export const WEIGHTS = { text: 50, type: 20, stock: 10, sold: 10, rating: 5, shop: 5 } as const;
/** Hàng cũ khi khách không hỏi hàng cũ: điểm "đúng loại hàng" còn 15/20 */
const USED_TYPE_POINTS = 15;
/** Chưa có đánh giá tính như 3 sao */
const NEUTRAL_STARS = 3;

const inStock = (r: SearchRow) => r.variants.some((v) => v.stock - v.reserved > 0);

export function isAccessory(r: SearchRow): boolean {
  const { slug, parent } = r.category;
  return slug === 'phu-kien' || slug === 'phu-kien-gaming' || parent?.slug === 'phu-kien';
}

/**
 * Có phân loại CÒN HÀNG đúng dung lượng, màu, giá khách hỏi không (cả ba trên cùng một phân loại).
 * Dung lượng cũng tính khi nằm trong tên ("MacBook Air 16GB/512GB").
 */
export function matchesVariantIntent(r: SearchRow, p: ParsedQuery): boolean {
  const nameWords = new Set(words(foldText(r.name)));
  return r.variants.some((v) => {
    if (v.stock - v.reserved <= 0) return false;
    if (p.minPrice !== undefined && v.price < p.minPrice) return false;
    if (p.maxPrice !== undefined && v.price > p.maxPrice) return false;
    const options = words(foldText(`${v.option1Value} ${v.option2Value}`));
    if (!p.storage.every((s) => nameWords.has(s) || options.includes(s))) return false;
    if (!p.color) return true;
    // Có dữ liệu viết liền như "XANHLÁ"
    return p.color.words.some((c) => options.some((o) => o === c || o.startsWith(c)));
  });
}

/** Độ khớp từ khóa 0–1: khớp đủ nhóm và phủ được bao nhiêu phần tên (bỏ phần shop tự thêm) */
export function textScore(name: string, groups: TermGroup[]): number {
  if (!groups.length) return 0.5;
  const key = sameProductKey(name).split(' ').filter(Boolean);
  if (!key.length) return 0;
  const covered = new Set<number>();
  let hit = 0;
  for (const g of groups) {
    const way = g.alternatives.find((w) => w.every((t) => key.some((k) => k.startsWith(t))));
    if (!way) continue;
    hit += 1;
    for (const t of way) key.forEach((k, i) => k.startsWith(t) && covered.add(i));
  }
  return 0.4 * (hit / groups.length) + 0.6 * (covered.size / key.length);
}

/** Điểm liên quan, thang 100 (công thức ở docs/phan-tich/15-quyet-dinh-tim-kiem.md mục 3) */
export function scoreRow(
  r: SearchRow,
  p: ParsedQuery,
  groups: TermGroup[],
  maxSold: number,
): number {
  const accessoryOk = isAccessory(r) === p.wantsAccessory;
  const type = !accessoryOk
    ? 0
    : isUsedListing(r.name) && p.condition !== 'used'
      ? USED_TYPE_POINTS
      : WEIGHTS.type;
  const sold = maxSold > 0 ? Math.log10(r.soldCount + 1) / Math.log10(maxSold + 1) : 0;
  const stars = r.ratingCount > 0 ? r.ratingTotal / r.ratingCount : NEUTRAL_STARS;
  // Shop "Chính hãng" (SHP-05) được đủ điểm uy tín, shop khác tính theo sao shop
  const shopStars = r.shop.official
    ? 5
    : r.shop.ratingCount > 0
      ? r.shop.ratingTotal / r.shop.ratingCount
      : NEUTRAL_STARS;
  return (
    textScore(r.name, groups) * WEIGHTS.text +
    type +
    (inStock(r) ? WEIGHTS.stock : 0) +
    sold * WEIGHTS.sold +
    (stars / 5) * WEIGHTS.rating +
    (shopStars / 5) * WEIGHTS.shop
  );
}

export type SearchSort =
  'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'rating';

const tenths = (r: SearchRow) =>
  r.ratingCount > 0 ? Math.round((r.ratingTotal * 10) / r.ratingCount) : -1;

/** Xếp kết quả; bằng nhau thì mới hơn trước, giống trang không có từ khóa */
export function sortRows(
  rows: SearchRow[],
  sort: SearchSort,
  p: ParsedQuery,
  groups: TermGroup[],
): SearchRow[] {
  const maxSold = Math.max(0, ...rows.map((r) => r.soldCount));
  const scores = new Map(
    sort === 'relevance' ? rows.map((r) => [r.id, scoreRow(r, p, groups, maxSold)]) : [],
  );
  const primary: Record<SearchSort, (a: SearchRow, b: SearchRow) => number> = {
    relevance: (a, b) => scores.get(b.id)! - scores.get(a.id)!,
    newest: () => 0,
    price_asc: (a, b) => a.minPrice - b.minPrice,
    price_desc: (a, b) => b.minPrice - a.minPrice,
    best_selling: (a, b) => b.soldCount - a.soldCount,
    rating: (a, b) => tenths(b) - tenths(a) || b.ratingCount - a.ratingCount,
  };
  const sorted = [...rows].sort(
    (a, b) =>
      primary[sort](a, b) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      a.id.localeCompare(b.id),
  );
  return sort === 'relevance' && isGenericQuery(rows, groups)
    ? oneListingPerModelFirst(sorted, p)
    : sorted;
}

/** Từ khóa khớp trọn tên một mẫu (ví dụ "iphone 17 pro max") thì độ khớp từ mức này trở lên */
export const SPECIFIC_MODEL_TEXT = 0.9;

/** Câu tìm chung chung ("tai nghe", "laptop"): không tin nào khớp trọn tên một mẫu */
function isGenericQuery(rows: SearchRow[], groups: TermGroup[]): boolean {
  return groups.length > 0 && rows.every((r) => textScore(r.name, groups) < SPECIFIC_MODEL_TEXT);
}

/**
 * Câu tìm chung chung: mỗi mẫu máy lấy tin tốt nhất lên trước, các tin cùng mẫu của gian hàng khác xếp sau,
 * để một mẫu bán chạy được nhiều gian hàng cùng bán không chiếm hết các vị trí đầu. Câu tìm đúng một mẫu
 * thì giữ nguyên để các tin của mẫu đó đứng đầu. Hàng sai loại (phụ kiện khi khách tìm máy) vẫn ở cuối.
 */
export function oneListingPerModelFirst(sorted: SearchRow[], p: ParsedQuery): SearchRow[] {
  const seen = new Set<string>();
  const first: SearchRow[] = [];
  const rest: SearchRow[] = [];
  for (const r of sorted) {
    const model = sameProductKey(r.name) || r.id;
    const rightType = isAccessory(r) === p.wantsAccessory;
    (rightType && !seen.has(model) ? first : rest).push(r);
    if (rightType) seen.add(model);
  }
  return [...first, ...rest];
}

export interface FacetValue {
  value: string;
  label: string;
  count: number;
}

export interface SearchFacets {
  brands: FacetValue[];
  locations: FacetValue[];
  conditions: FacetValue[];
  /** Số sản phẩm còn hàng */
  inStock: number;
  /** Số sản phẩm của shop "Chính hãng" */
  official: number;
}

export interface FacetFilters {
  /** Các hãng đang chọn (mã); rỗng = không lọc hãng */
  brands?: string[];
  location?: string;
  condition?: Condition | null;
  inStock?: boolean;
  official?: boolean;
}

const brandKey = (r: SearchRow) => r.brand?.slug ?? null;
const conditionOf = (r: SearchRow): Condition => (isUsedListing(r.name) ? 'used' : 'new');

function passes(r: SearchRow, f: FacetFilters, skip?: keyof FacetFilters): boolean {
  if (skip !== 'brands' && f.brands?.length && !f.brands.includes(brandKey(r) ?? '')) return false;
  if (skip !== 'location' && f.location && shopLocation(r.shop.pickupAddress) !== f.location) {
    return false;
  }
  if (skip !== 'condition' && f.condition && conditionOf(r) !== f.condition) return false;
  if (skip !== 'inStock' && f.inStock && !inStock(r)) return false;
  if (skip !== 'official' && f.official && !r.shop.official) return false;
  return true;
}

export const applyFacets = (rows: SearchRow[], f: FacetFilters) => rows.filter((r) => passes(r, f));

function tally(values: Array<string | null>, label: (v: string) => string): FacetValue[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, label: label(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
}

const CONDITION_LABELS: Record<Condition, string> = { new: 'Hàng mới', used: 'Hàng cũ' };

/** Đếm cho từng bộ lọc: mỗi bộ lọc đếm trên kết quả đã áp các bộ lọc còn lại, để đổi lựa chọn vẫn thấy số */
export function buildFacets(rows: SearchRow[], f: FacetFilters): SearchFacets {
  const names = new Map(rows.flatMap((r) => (r.brand ? [[r.brand.slug, r.brand.name]] : [])));
  return {
    brands: tally(
      rows.filter((r) => passes(r, f, 'brands')).map(brandKey),
      (slug) => names.get(slug) ?? slug,
    ),
    locations: tally(
      rows.filter((r) => passes(r, f, 'location')).map((r) => shopLocation(r.shop.pickupAddress)),
      (v) => v,
    ),
    conditions: tally(
      rows.filter((r) => passes(r, f, 'condition')).map(conditionOf),
      (v) => CONDITION_LABELS[v as Condition],
    ),
    inStock: rows.filter((r) => passes(r, f, 'inStock') && inStock(r)).length,
    official: rows.filter((r) => passes(r, f, 'official') && r.shop.official).length,
  };
}
