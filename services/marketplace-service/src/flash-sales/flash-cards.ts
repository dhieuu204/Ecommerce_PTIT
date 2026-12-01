import type { Prisma } from '../../generated/prisma';
import type { PrismaService } from '../prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

/** Giá Flash đang chạy hiện trên thẻ sản phẩm (FLS-03) */
export interface CardFlash {
  /** Giá Flash thấp nhất trong các phân loại còn suất */
  price: number;
  endAt: Date;
}

/**
 * Thêm `flash` vào thẻ sản phẩm: giá Flash thấp nhất của các phân loại đang trong khung, còn suất và vẫn rẻ
 * hơn giá bán. Lọc và sắp xếp theo giá ở trang tìm kiếm vẫn dùng giá thường (docs/phan-tich/16 mục 7).
 */
export async function withFlash<T extends { id: string }>(
  db: Db,
  cards: T[],
  now = new Date(),
): Promise<Array<T & { flash: CardFlash | null }>> {
  if (!cards.length) return [];
  const rows = await db.flashSaleItem.findMany({
    where: {
      productId: { in: cards.map((c) => c.id) },
      startAt: { lte: now },
      endAt: { gt: now },
      removedAt: null,
      variant: { active: true },
    },
    include: { variant: { select: { price: true } } },
  });
  const best = new Map<string, CardFlash>();
  for (const r of rows) {
    if (r.sold >= r.quantity || r.flashPrice >= r.variant.price) continue;
    const cur = best.get(r.productId);
    if (!cur || r.flashPrice < cur.price)
      best.set(r.productId, { price: r.flashPrice, endAt: r.endAt });
  }
  return cards.map((c) => ({ ...c, flash: best.get(c.id) ?? null }));
}

/** Giá Flash ở trang sản phẩm: khung đang chạy, hoặc khung sắp tới gần nhất */
export interface ProductFlashSale {
  startAt: Date;
  endAt: Date;
  running: boolean;
  /** Mỗi người mua tối đa bao nhiêu món giá Flash cho mỗi phân loại */
  perUserLimit: number;
  variants: Array<{ variantId: string; flashPrice: number; quantity: number; remaining: number }>;
}

/** Flash Sale của một sản phẩm (trang sản phẩm): khung đang chạy, hoặc khung sắp tới gần nhất */
export async function productFlashSale(
  db: Db,
  productId: string,
  perUserLimit: number,
  now = new Date(),
): Promise<ProductFlashSale | null> {
  const rows = await db.flashSaleItem.findMany({
    where: { productId, endAt: { gt: now }, removedAt: null, variant: { active: true } },
    include: { variant: { select: { price: true } } },
    orderBy: { startAt: 'asc' },
  });
  // Shop hạ giá bán xuống dưới giá Flash thì dòng đó không còn là Flash Sale (giống flash-pricing.ts)
  const valid = rows.filter((r) => r.flashPrice < r.variant.price);
  const first = valid[0];
  if (!first) return null;
  return {
    startAt: first.startAt,
    endAt: first.endAt,
    running: first.startAt <= now,
    perUserLimit,
    variants: valid
      .filter((r) => r.startAt.getTime() === first.startAt.getTime())
      .map((r) => ({
        variantId: r.variantId,
        flashPrice: r.flashPrice,
        quantity: r.quantity,
        remaining: Math.max(0, r.quantity - r.sold),
      })),
  };
}
