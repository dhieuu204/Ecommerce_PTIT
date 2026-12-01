import { Prisma } from '../../generated/prisma';
import { parseSpecSelection } from './specs';

/** Điều kiện SQL cho tham số `specs`: mỗi thông số khớp một trong các giá trị đã chọn (bảng sản phẩm là `p`) */
export function specConditions(raw: string | undefined): Prisma.Sql[] {
  const selection = raw ? parseSpecSelection(raw) : null;
  if (!selection) return [];
  return Object.entries(selection).map(([key, values]) => {
    const any = values.map(
      (value) => Prisma.sql`p.specs @> ${JSON.stringify([{ key, value }])}::jsonb`,
    );
    return Prisma.sql`(${Prisma.join(any, ' OR ')})`;
  });
}
