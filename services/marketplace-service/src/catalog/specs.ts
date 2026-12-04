import { foldText } from './search/parse-query';

/** Một ô trong mẫu thông số của danh mục (CAT-06) */
export interface SpecField {
  /** Mã cố định của ô; đổi nhãn không làm mất dữ liệu đã nhập */
  key: string;
  label: string;
  /** Chỉ được chọn trong danh sách; trống = gõ tự do */
  options?: string[];
  /** Người mua lọc được theo ô này ở trang danh mục */
  filterable: boolean;
}

/** Một dòng thông số của sản phẩm; `key` có khi thuộc mẫu danh mục */
export interface ProductSpec {
  key?: string;
  label: string;
  value: string;
}

/** Mức giá lọc nhanh của danh mục (đồng); thiếu một đầu là "dưới" hoặc "trên" */
export interface PriceRange {
  min?: number;
  max?: number;
}

interface WithTemplate {
  specTemplate: unknown;
  priceRanges: unknown;
}

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Mẫu thông số đang dùng: của chính danh mục, chưa đặt thì theo danh mục cha */
export function templateOf(c: WithTemplate & { parent?: WithTemplate | null }): SpecField[] {
  const own = asArray<SpecField>(c.specTemplate);
  return own.length > 0 ? own : asArray<SpecField>(c.parent?.specTemplate);
}

/** Mức giá lọc nhanh đang dùng: của chính danh mục, chưa đặt thì theo danh mục cha */
export function priceRangesOf(c: WithTemplate & { parent?: WithTemplate | null }): PriceRange[] {
  const own = asArray<PriceRange>(c.priceRanges);
  return own.length > 0 ? own : asArray<PriceRange>(c.parent?.priceRanges);
}

export const specsOf = (v: unknown): ProductSpec[] => asArray<ProductSpec>(v);

/** So nhãn không phân biệt hoa thường, dấu, khoảng trắng */
export const foldLabel = (label: string) => foldText(label).replace(/\s+/g, ' ').trim();

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Khúc "Thông số nổi bật" trong mô tả hàng cũ (các dòng "- Nhãn: giá trị") */
export function parseDescriptionSpecs(
  description: string,
): Array<{ label: string; value: string }> {
  const at = description.indexOf('Thông số nổi bật');
  if (at < 0) return [];
  const out: Array<{ label: string; value: string }> = [];
  for (const raw of description.slice(at).replace(/\r\n?/g, '\n').split('\n').slice(1)) {
    const line = raw.trim();
    if (!line) {
      if (out.length > 0) break;
      continue;
    }
    const m = /^[-•*]\s+([^:]+):(.+)$/.exec(line);
    if (!m) {
      // Hết khúc thông số; chữ phía sau không phải thông số dù có dấu hai chấm
      if (!/^[-•*]\s/.test(line)) break;
      continue;
    }
    const label = clean(m[1]!);
    const value = clean(m[2]!);
    if (label && value) out.push({ label, value });
  }
  return out;
}

export const MAX_SPECS = 40;
export const SPEC_LABEL_MAX = 60;
export const SPEC_VALUE_MAX = 200;

/** Chép thông số từ mô tả sang cột: nhãn trùng một ô của mẫu thì gắn mã ô đó, còn lại là dòng riêng */
export function specsFromDescription(description: string, template: SpecField[]): ProductSpec[] {
  const seen = new Set<string>();
  const out: ProductSpec[] = [];
  for (const { label, value } of parseDescriptionSpecs(description)) {
    const folded = foldLabel(label);
    if (seen.has(folded)) continue;
    seen.add(folded);
    const field = template.find((f) => foldLabel(f.label) === folded);
    out.push({
      ...(field ? { key: field.key } : {}),
      label: (field?.label ?? label).slice(0, SPEC_LABEL_MAX),
      value: value.slice(0, SPEC_VALUE_MAX),
    });
  }
  return out.slice(0, MAX_SPECS);
}

/**
 * Kiểm và chuẩn hóa thông số seller gửi. Ô thuộc mẫu lấy nhãn của mẫu và đứng trước theo thứ tự mẫu; mã không còn
 * trong mẫu thành dòng riêng; dòng trống bị bỏ. Trả lỗi theo từng ô (`specs.2.value`).
 */
export function normalizeSpecs(
  input: Array<{ key?: string | null; label: string; value: string }>,
  template: SpecField[],
): { specs: ProductSpec[]; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const byKey = new Map(template.map((f) => [f.key, f]));
  const seen = new Set<string>();
  const rows: ProductSpec[] = [];
  input.forEach((raw, i) => {
    const value = clean(raw.value);
    if (!value) {
      // Ô của mẫu để trống là bỏ; dòng tự thêm có tên mà thiếu giá trị thì nhắc
      if (!raw.key && clean(raw.label)) {
        errors[`specs.${i}.value`] = `Vui lòng nhập giá trị của "${clean(raw.label)}".`;
      }
      return;
    }
    const field = raw.key ? byKey.get(raw.key) : undefined;
    const label = field ? field.label : clean(raw.label);
    if (!label) {
      errors[`specs.${i}.label`] = 'Vui lòng nhập tên thông số.';
      return;
    }
    const folded = foldLabel(label);
    if (seen.has(folded)) {
      errors[`specs.${i}.label`] = `Thông số "${label}" bị trùng.`;
      return;
    }
    seen.add(folded);
    if (field?.options?.length && !field.options.includes(value)) {
      errors[`specs.${i}.value`] = `${label} chỉ chọn trong danh sách.`;
      return;
    }
    // Tự gõ một dòng trùng nhãn của mẫu thì tính là ô của mẫu, để lọc được
    const matched = field ?? template.find((f) => foldLabel(f.label) === folded);
    if (!field && matched?.options?.length && !matched.options.includes(value)) {
      errors[`specs.${i}.value`] = `${matched.label} chỉ chọn trong danh sách.`;
      return;
    }
    rows.push({
      ...(matched ? { key: matched.key } : {}),
      label: matched?.label ?? label,
      value,
    });
  });
  const order = new Map(template.map((f, i) => [f.key, i]));
  const rank = (s: ProductSpec) => (s.key ? order.get(s.key)! : template.length);
  return { specs: rows.sort((a, b) => rank(a) - rank(b)), errors };
}

/** Thông số để hiện: nhãn theo mẫu hiện tại (admin đổi nhãn thì hàng cũ đổi theo) */
export function displaySpecs(specs: ProductSpec[], template: SpecField[]): ProductSpec[] {
  const byKey = new Map(template.map((f) => [f.key, f.label]));
  return specs.map((s) => {
    const label = s.key ? byKey.get(s.key) : undefined;
    // Mã không còn trong mẫu: hiện như dòng riêng
    return label ? { ...s, label } : { label: s.label, value: s.value };
  });
}

// ----- Bộ lọc ở trang danh mục -----

/** Lựa chọn thông số: mã ô → các giá trị (một trong các giá trị là đạt) */
export type SpecSelection = Record<string, string[]>;

export interface FilterRow {
  brand: { slug: string; name: string } | null;
  specs: ProductSpec[];
}

export interface FilterValue {
  value: string;
  label: string;
  count: number;
}

export interface CategoryFilters {
  brands: FilterValue[];
  specs: Array<{ key: string; label: string; values: FilterValue[] }>;
}

/** Mỗi ô hiện tối đa bao nhiêu giá trị (nhiều sản phẩm nhất trước) */
const MAX_VALUES = 16;

const hasSpec = (row: FilterRow, key: string, values: string[]) =>
  row.specs.some((s) => s.key === key && values.includes(s.value));

/** Số đầu tiên trong giá trị, để "8 GB" đứng trước "16 GB" */
const leadingNumber = (v: string) => {
  const m = /\d+(?:[.,]\d+)?/.exec(v);
  return m ? Number(m[0].replace(',', '.')) : Number.POSITIVE_INFINITY;
};

/**
 * Đếm cho bộ lọc hãng và thông số: mỗi bộ lọc đếm trên hàng đã áp các bộ lọc còn lại, để đổi lựa chọn vẫn thấy số.
 * Giá trị đang chọn luôn hiện (kể cả khi đếm ra 0) để còn bỏ chọn được.
 */
export function buildCategoryFilters(
  rows: FilterRow[],
  template: SpecField[],
  selected: { brands: string[]; specs: SpecSelection },
): CategoryFilters {
  // Chọn nhiều hãng: hàng của hãng nào trong số đã chọn cũng được (Test 3, DM-01)
  const passes = (r: FilterRow, skip: string | null) =>
    (skip === 'brand' ||
      selected.brands.length === 0 ||
      (!!r.brand && selected.brands.includes(r.brand.slug))) &&
    Object.entries(selected.specs).every(([k, vs]) => skip === k || hasSpec(r, k, vs));

  const brands = new Map<string, FilterValue>();
  for (const r of rows) {
    if (!r.brand || !passes(r, 'brand')) continue;
    const v = brands.get(r.brand.slug) ?? { value: r.brand.slug, label: r.brand.name, count: 0 };
    brands.set(r.brand.slug, { ...v, count: v.count + 1 });
  }

  const specs = template
    .filter((f) => f.filterable)
    .map((f) => {
      const counts = new Map((selected.specs[f.key] ?? []).map((v) => [v, 0]));
      for (const r of rows) {
        const value = r.specs.find((s) => s.key === f.key)?.value;
        if (value && passes(r, f.key)) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      const chosen = new Set(selected.specs[f.key] ?? []);
      const values = [...counts]
        .sort((a, b) => Number(chosen.has(b[0])) - Number(chosen.has(a[0])) || b[1] - a[1])
        .slice(0, MAX_VALUES)
        .sort((a, b) => leadingNumber(a[0]) - leadingNumber(b[0]) || a[0].localeCompare(b[0], 'vi'))
        .map(([value, count]) => ({ value, label: value, count }));
      // Số hàng bộ lọc này đang xét (đã áp các bộ lọc khác), để biết một giá trị duy nhất có thu hẹp được không
      const total = rows.filter((r) => passes(r, f.key)).length;
      return { key: f.key, label: f.label, values, total };
    })
    // Ẩn bộ lọc vô ích: không có giá trị, hoặc chỉ một giá trị mà mọi hàng đều có. Một giá trị mà chỉ vài hàng
    // có (ô thông số mới thêm, ví dụ "Chuẩn sạc 45W") vẫn hiện vì lọc ra được (Test 3, DM-04).
    .filter(
      (f) =>
        f.values.length > 1 ||
        (f.values.length === 1 && f.values[0]!.count < f.total) ||
        (selected.specs[f.key]?.length ?? 0) > 0,
    )
    .map(({ total: _total, ...f }) => f);

  return {
    brands: [...brands.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'),
    ),
    specs,
  };
}

const MAX_SPEC_FILTERS = 10;
const MAX_VALUES_PER_FILTER = 10;

/** Đọc tham số `specs` (JSON {"ram":["8 GB"]}); sai dạng trả null */
export function parseSpecSelection(raw: string): SpecSelection | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const entries = Object.entries(data);
  if (entries.length > MAX_SPEC_FILTERS) return null;
  for (const [key, values] of entries) {
    if (!SPEC_KEY.test(key) || !Array.isArray(values)) return null;
    if (values.length === 0 || values.length > MAX_VALUES_PER_FILTER) return null;
    if (!values.every((v) => typeof v === 'string' && v.length > 0 && v.length <= SPEC_VALUE_MAX))
      return null;
  }
  return data as SpecSelection;
}

export const SPEC_KEY = /^[a-z0-9_]{1,40}$/;

/** Tối đa bấy nhiêu hãng trong một lần lọc */
export const MAX_BRAND_FILTER = 10;
const BRAND_SLUG = /^[a-z0-9-]{1,60}$/;

/**
 * Tham số `brand`: một hoặc nhiều mã hãng cách nhau bởi dấu phẩy ("samsung,xiaomi"). Bỏ mã sai dạng và mã trùng,
 * giữ tối đa MAX_BRAND_FILTER mã. Không có mã hợp lệ nào = không lọc hãng.
 */
export function parseBrandList(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const slugs = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => BRAND_SLUG.test(s));
  return [...new Set(slugs)].slice(0, MAX_BRAND_FILTER);
}
