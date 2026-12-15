import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { FlashHoursService } from './flash-hours.service';
import { slotOrFail, variantName } from './flash-sales.service';
import { slotAt } from './slots';

export interface FlashMonitorItem {
  itemId: string;
  productId: string;
  productName: string;
  variantName: string;
  shopName: string;
  image: string | null;
  flashPrice: number;
  price: number;
  quantity: number;
  sold: number;
  /** Số món của các dòng đơn có giá Flash mà đơn con chưa bị hủy */
  activeLines: number;
  /** Đơn con đặt giá thường sau khi hết suất (cùng phân loại, trong khung) */
  normalOrders: number;
  removed: boolean;
}

export interface FlashMonitorView {
  slot: { startAt: Date; endAt: Date; running: boolean };
  items: FlashMonitorItem[];
  totals: { quantity: number; sold: number; activeLines: number; normalOrders: number };
  /** Số đã bán không vượt số suất và khớp đúng số món trong các đơn còn hiệu lực */
  consistent: boolean;
  at: Date;
}

/**
 * Phòng theo dõi Flash Sale (tài liệu 20): số suất, đã bán, đơn giá Flash còn hiệu lực của một khung, kèm kiểm tra
 * "không bán vượt số suất". Trang Quản trị tải lại khi nhận sự kiện realtime `flash:changed`.
 */
@Injectable()
export class FlashMonitorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hours: FlashHoursService,
  ) {}

  async view(startAt?: string, now = new Date()): Promise<FlashMonitorView> {
    const hours = await this.hours.hours();
    const slot = startAt ? slotOrFail(startAt, hours) : slotAt(now, hours);
    // Không chọn khung: mọi suất đang chạy lúc này (giống cách tính giá Flash khi mua)
    const rows = await this.prisma.flashSaleItem.findMany({
      where: startAt ? { startAt: slot.startAt } : { startAt: { lte: now }, endAt: { gt: now } },
      include: {
        variant: true,
        product: {
          select: {
            name: true,
            images: { select: { url: true }, orderBy: { sort: 'asc' }, take: 1 },
            shop: { select: { name: true } },
          },
        },
      },
      orderBy: [{ sold: 'desc' }, { id: 'asc' }],
    });
    const ids = rows.map((r) => r.id);
    const lines = ids.length
      ? await this.prisma.orderItem.groupBy({
          by: ['flashSaleItemId'],
          where: { flashSaleItemId: { in: ids }, shopOrder: { status: { not: 'CANCELLED' } } },
          _sum: { quantity: true },
        })
      : [];
    const normal = rows.length
      ? await this.prisma.orderItem.groupBy({
          by: ['variantId'],
          where: {
            variantId: { in: rows.map((r) => r.variantId) },
            flashSaleItemId: null,
            shopOrder: {
              status: { not: 'CANCELLED' },
              createdAt: { gte: slot.startAt, lt: slot.endAt },
            },
          },
          _count: { _all: true },
        })
      : [];
    const items = rows.map<FlashMonitorItem>((r) => ({
      itemId: r.id,
      productId: r.productId,
      productName: r.product.name,
      variantName: variantName(r.variant),
      shopName: r.product.shop.name ?? '',
      image: r.product.images[0]?.url ?? null,
      flashPrice: r.flashPrice,
      price: r.variant.price,
      quantity: r.quantity,
      sold: r.sold,
      activeLines: lines.find((l) => l.flashSaleItemId === r.id)?._sum.quantity ?? 0,
      normalOrders: normal.find((n) => n.variantId === r.variantId)?._count._all ?? 0,
      removed: !!r.removedAt,
    }));
    const sum = (k: 'quantity' | 'sold' | 'activeLines' | 'normalOrders') =>
      items.reduce((n, i) => n + i[k], 0);
    return {
      slot: { ...slot, running: slot.startAt <= now && now < slot.endAt },
      items,
      totals: {
        quantity: sum('quantity'),
        sold: sum('sold'),
        activeLines: sum('activeLines'),
        normalOrders: sum('normalOrders'),
      },
      consistent: items.every((i) => i.sold <= i.quantity && i.sold === i.activeLines),
      at: now,
    };
  }
}
