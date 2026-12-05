/**
 * Thông số sản phẩm (CAT-06) và gợi ý thương hiệu theo tên (CAT-05), port từ apps/web/src/lib/specs.ts:
 * đọc thông số cũ trong mô tả (hàng chưa nhập theo ô), các dòng thông số ở form người bán.
 */
import type { ProductSpec, SellerBrand, SpecField } from './catalog-types';

// ----- Thông số trong mô tả (hàng cũ chưa nhập theo ô) -----

const HEADING = 'Thông số nổi bật';
const isHeading = (line: string) => line.trim().replace(/:$/, '') === HEADING;
const isBullet = (line: string) => /^[-•*]\s/.test(line.trim());

/** "Thông số nổi bật" trong mô tả (các dòng "- Nhãn: giá trị" ngay sau tiêu đề) */
export function descriptionSpecs(description: string): Array<{ label: string; value: string }> {
  const lines = description.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex(isHeading);
  if (at < 0) return [];
  const out: Array<{ label: string; value: string }> = [];
  for (let i = at + 1; i < lines.length && isBullet(lines[i]!); i++) {
    const m = /^[-•*]\s+([^:]+):(.+)$/.exec(lines[i]!.trim());
    if (m) out.push({ label: m[1]!.trim(), value: m[2]!.trim() });
  }
  return out;
}

/** Mô tả bỏ khúc "Thông số nổi bật" vì đã hiện trong bảng thông số */
export function withoutSpecs(description: string): string {
  const lines = description.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex(isHeading);
  if (at < 0) return description;
  let end = at + 1;
  while (end < lines.length && isBullet(lines[end]!)) end++;
  return [...lines.slice(0, at), ...lines.slice(end)]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ----- Bộ lọc thông số (gửi API dạng ?specs={"ram":["8 GB"]}) -----

export type SpecSelection = Record<string, string[]>;

/** undefined khi không chọn gì, để bỏ khỏi tham số */
export function writeSpecSelection(selection: SpecSelection): string | undefined {
  const entries = Object.entries(selection).filter(([, v]) => v.length > 0);
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : undefined;
}

export function toggleSpec(selection: SpecSelection, key: string, value: string): SpecSelection {
  const now = selection[key] ?? [];
  const next = now.includes(value) ? now.filter((v) => v !== value) : [...now, value];
  const rest = Object.fromEntries(Object.entries(selection).filter(([k]) => k !== key));
  return next.length ? { ...rest, [key]: next } : rest;
}

// ----- Các dòng thông số đang nhập ở form sản phẩm -----

/** Một dòng đang nhập; có `key` là ô của mẫu danh mục */
export interface SpecRow {
  id: string;
  key?: string;
  label: string;
  value: string;
}

/** Bỏ dấu, chữ thường, gộp khoảng trắng để so tên */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Dòng ứng với một ô của mẫu: đúng mã, hoặc dòng tự thêm trùng tên */
export function rowOfField(rows: SpecRow[], field: SpecField): SpecRow | undefined {
  return (
    rows.find((r) => r.key === field.key) ??
    rows.find((r) => !r.key && fold(r.label) === fold(field.label))
  );
}

/** Các dòng không thuộc ô nào của mẫu: dòng tự thêm và ô của danh mục cũ sau khi đổi danh mục */
export function customRows(rows: SpecRow[], template: SpecField[]): SpecRow[] {
  const used = new Set(template.map((f) => rowOfField(rows, f)?.id));
  return rows.filter((r) => !used.has(r.id));
}

export function setField(rows: SpecRow[], field: SpecField, value: string, id: string): SpecRow[] {
  const row = rowOfField(rows, field);
  const next = { key: field.key, label: field.label, value };
  return row
    ? rows.map((r) => (r.id === row.id ? { ...next, id: r.id } : r))
    : [...rows, { ...next, id }];
}

/** Các dòng gửi lên máy chủ; `ids[i]` là dòng ứng với specs[i] để báo lỗi đúng ô */
export function specsToSend(
  rows: SpecRow[],
  template: SpecField[],
): { specs: ProductSpec[]; ids: string[] } {
  const custom = new Set(customRows(rows, template).map((r) => r.id));
  const kept = rows.filter((r) => r.value.trim() || (custom.has(r.id) && r.label.trim()));
  return {
    specs: kept.map((r) => ({
      ...(r.key ? { key: r.key } : {}),
      label: r.label.trim(),
      value: r.value.trim(),
    })),
    ids: kept.map((r) => r.id),
  };
}

/** Hãng đầu tiên có tên hoặc từ khóa nằm trọn trong tên sản phẩm */
export function suggestBrand(name: string, brands: SellerBrand[]): SellerBrand | null {
  const tokens = new Set(fold(name).split(/[^a-z0-9]+/));
  return (
    brands.find((b) => b.keywords.some((p) => p.split(' ').every((w) => tokens.has(w)))) ?? null
  );
}
