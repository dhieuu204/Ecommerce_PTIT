import type { Prisma } from '../../generated/prisma';
import type { PrismaService } from '../prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

/** Một phân loại đang bán giá Flash Sale (khung đang chạy) */
export interface FlashOffer {
  itemId: string;
  variantId: string;
  flashPrice: number;
  /** Số suất còn lại */
  remaining: number;
  endAt: Date;
}

/** Giá Flash của một dòng giỏ/đặt hàng: đang áp, hay vì sao không áp */
export interface LineFlash {
  /** Dòng đăng ký Flash Sale đang áp cho dòng này; null = giá thường */
  itemId: string | null;
  /** Giờ kết thúc khung (để hiện đồng hồ) */
  endAt: Date;
  flashPrice: number;
  /** Vì sao dòng này tính giá thường dù phân loại đang Flash Sale; null khi đang áp */
  note: string | null;
}

export interface LinePrice {
  price: number;
  originalPrice: number | null;
  flash: LineFlash | null;
}

/** Các phân loại đang có giá Flash lúc `now` (khung đang chạy, còn suất) */
export async function activeOffers(
  db: Db,
  variantIds: string[],
  now: Date,
): Promise<Map<string, FlashOffer>> {
  if (!variantIds.length) return new Map();
  const rows = await db.flashSaleItem.findMany({
    where: {
      variantId: { in: variantIds },
      startAt: { lte: now },
      endAt: { gt: now },
      // Admin đã gỡ khỏi khung (FLS-05): bán giá thường
      removedAt: null,
    },
  });
  return new Map(
    rows.map((r) => [
      r.variantId,
      {
        itemId: r.id,
        variantId: r.variantId,
        flashPrice: r.flashPrice,
        remaining: Math.max(0, r.quantity - r.sold),
        endAt: r.endAt,
      },
    ]),
  );
}

/** Số món giá Flash người mua đã mua theo từng dòng đăng ký, tính các đơn con chưa bị hủy */
export async function boughtByBuyer(
  db: Db,
  buyerId: string,
  itemIds: string[],
): Promise<Map<string, number>> {
  if (!itemIds.length) return new Map();
  const rows = await db.$queryRaw<Array<{ id: string; quantity: bigint }>>`
    SELECT oi.flash_sale_item_id AS id, sum(oi.quantity) AS quantity
    FROM order_items oi
    JOIN shop_orders so ON so.id = oi.shop_order_id
    JOIN orders o ON o.id = so.order_id
    WHERE o.buyer_id = ${buyerId}::uuid AND so.status <> 'CANCELLED'
      AND oi.flash_sale_item_id::text = ANY(${itemIds}::text[])
    GROUP BY oi.flash_sale_item_id`;
  return new Map(rows.map((r) => [r.id, Number(r.quantity)]));
}

/**
 * Giá của một dòng (FLS-02). Giá Flash chỉ áp khi CẢ dòng nằm trong số suất còn lại và giới hạn mỗi người
 * (quyết định 3 trong docs/phan-tich/16); vượt thì cả dòng tính giá thường kèm lý do. Shop đổi giá bán xuống
 * thấp hơn giá Flash thì dùng giá bán. Giá gạch ngang khi đang Flash là giá gốc (nếu có) hoặc giá bán thường.
 */
export function priceLine(
  variant: { price: number; originalPrice: number | null },
  quantity: number,
  offer: FlashOffer | undefined,
  bought: number,
  perUserLimit: number,
): LinePrice {
  const normal = { price: variant.price, originalPrice: variant.originalPrice, flash: null };
  if (!offer || offer.flashPrice >= variant.price) return normal;
  const allowed = Math.min(offer.remaining, perUserLimit - bought);
  const flash = { itemId: null, endAt: offer.endAt, flashPrice: offer.flashPrice };
  if (allowed <= 0) {
    const note =
      offer.remaining <= 0
        ? 'Đã hết suất Flash Sale, tính giá thường.'
        : `Bạn đã mua đủ ${perUserLimit} sản phẩm giá Flash Sale, tính giá thường.`;
    return { ...normal, flash: { ...flash, note } };
  }
  if (quantity > allowed) {
    return {
      ...normal,
      flash: {
        ...flash,
        note: `Giá Flash Sale chỉ áp khi mua tối đa ${allowed} sản phẩm, đang tính giá thường.`,
      },
    };
  }
  return {
    price: offer.flashPrice,
    originalPrice: variant.originalPrice ?? variant.price,
    flash: { ...flash, itemId: offer.itemId, note: null },
  };
}
