import { AppError } from '@san/nest-common';
import { foldLabel, type PriceRange, type SpecField } from '../catalog/specs';
import { foldText, words } from '../catalog/search/parse-query';
import type { PriceRangeDto, SpecFieldDto } from './dto/category.dto';

function invalid(fields: Record<string, string>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', { fields });
}

/** Mẫu thông số sạch: không trùng tên, mỗi ô có mã riêng (ô mới lấy mã theo tên), bỏ giá trị trống và trùng */
export function cleanTemplate(input: SpecFieldDto[]): SpecField[] {
  const errors: Record<string, string> = {};
  const labels = new Set<string>();
  const keys = new Set<string>();
  // Giữ chỗ mã đang có trước, ô mới không được lấy trùng
  for (const [i, f] of input.entries()) {
    if (!f.key) continue;
    if (keys.has(f.key)) errors[`specTemplate.${i}.label`] = 'Thông số bị trùng.';
    keys.add(f.key);
  }
  const out = input.map((f, i): SpecField => {
    const label = f.label.replace(/\s+/g, ' ').trim();
    const folded = foldLabel(label);
    if (labels.has(folded)) errors[`specTemplate.${i}.label`] = `Thông số "${label}" bị trùng.`;
    labels.add(folded);
    const options = [
      ...new Set((f.options ?? []).map((o) => o.replace(/\s+/g, ' ').trim()).filter(Boolean)),
    ];
    let key = f.key ?? '';
    if (!key) {
      const base = words(foldText(label)).join('_').slice(0, 34) || 'spec';
      key = base;
      for (let n = 2; keys.has(key); n++) key = `${base}_${n}`;
      keys.add(key);
    }
    return {
      key,
      label,
      ...(options.length ? { options } : {}),
      filterable: f.filterable ?? false,
    };
  });
  if (Object.keys(errors).length) throw invalid(errors);
  return out;
}

/** Mức giá sạch: có ít nhất một đầu, đầu dưới nhỏ hơn đầu trên, xếp từ rẻ đến đắt */
export function cleanPriceRanges(input: PriceRangeDto[]): PriceRange[] {
  const errors: Record<string, string> = {};
  const out = input.map((r, i): PriceRange => {
    const min = r.min ?? undefined;
    const max = r.max ?? undefined;
    if (min === undefined && max === undefined) {
      errors[`priceRanges.${i}`] = 'Nhập giá từ hoặc giá đến.';
    } else if (min !== undefined && max !== undefined && min >= max) {
      errors[`priceRanges.${i}`] = 'Giá từ phải nhỏ hơn giá đến.';
    }
    return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  });
  if (Object.keys(errors).length) throw invalid(errors);
  return out.sort((a, b) => (a.min ?? 0) - (b.min ?? 0) || (a.max ?? 0) - (b.max ?? 0));
}
