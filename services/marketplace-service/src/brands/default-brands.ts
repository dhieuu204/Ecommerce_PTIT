import type { Prisma } from '../../generated/prisma';

export interface BrandEntry {
  /** Mã trên đường dẫn và bộ lọc (brands.slug) */
  key: string;
  label: string;
  /** Từ không dấu, chữ thường: có trong câu tìm thì hiểu là hãng này */
  words: string[];
}

/** Hãng tạo sẵn lúc chạy lần đầu. Hãng phụ kiện đứng trước để "Ốp NOMAD cho iPhone" tính là NOMAD */
export const DEFAULT_BRANDS: BrandEntry[] = [
  { key: 'nomad', label: 'NOMAD', words: ['nomad'] },
  { key: 'anker', label: 'Anker', words: ['anker'] },
  { key: 'logitech', label: 'Logitech', words: ['logitech'] },
  { key: 'jbl', label: 'JBL', words: ['jbl'] },
  {
    key: 'apple',
    label: 'Apple',
    words: ['apple', 'iphone', 'ipad', 'macbook', 'airpods', 'imac', 'mac'],
  },
  { key: 'samsung', label: 'Samsung', words: ['samsung', 'galaxy'] },
  { key: 'xiaomi', label: 'Xiaomi', words: ['xiaomi', 'redmi', 'poco'] },
  { key: 'oppo', label: 'OPPO', words: ['oppo'] },
  { key: 'asus', label: 'Asus', words: ['asus', 'vivobook', 'zenbook'] },
  { key: 'lg', label: 'LG', words: ['lg', 'ultragear'] },
  { key: 'sony', label: 'Sony', words: ['sony', 'playstation', 'dualsense', 'xperia'] },
  { key: 'nintendo', label: 'Nintendo', words: ['nintendo'] },
];

/** Tạo các hãng mặc định còn thiếu (hãng đã có, kể cả admin đã sửa, giữ nguyên) */
export async function ensureDefaultBrands(db: {
  brand: Pick<Prisma.TransactionClient['brand'], 'createMany'>;
}): Promise<void> {
  await db.brand.createMany({
    data: DEFAULT_BRANDS.map((b, i) => ({
      name: b.label,
      slug: b.key,
      keywords: b.words,
      sort: (i + 1) * 10,
    })),
    skipDuplicates: true,
  });
}
