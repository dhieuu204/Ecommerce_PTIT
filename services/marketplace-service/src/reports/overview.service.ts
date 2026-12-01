import { Injectable } from '@nestjs/common';
import type { AuthUser } from '@san/nest-common';
import type { Permission } from '@san/shared';
import { PrismaService } from '../prisma.service';
import { ratingAvg } from '../reviews/rating';
import { vacationView, POLICY_SELECT, type VacationView } from '../shops/shop-policy';
import { num } from './report-range';
import { ReportsService, type DailyOperations, type TopProduct } from './reports.service';

/** Đơn và giá trị đặt hàng của một khoảng */
export interface OrderFigure {
  orderCount: number;
  orderValue: number;
}

export interface SalesFigures {
  today: OrderFigure;
  yesterday: OrderFigure;
  /** 7 ngày gần nhất gồm hôm nay, và 7 ngày trước đó */
  week: OrderFigure;
  previousWeek: OrderFigure;
  /** Từng ngày trong 7 ngày gần nhất */
  daily: DailyOperations[];
  topProducts: TopProduct[];
}

/** Trang tổng quan của shop (RPT-03) */
export interface ShopOverview {
  shop: {
    id: string;
    name: string;
    status: string;
    vacation: VacationView | null;
    ratingAvg: number | null;
    ratingCount: number;
    followerCount: number;
    activeProducts: number;
  };
  /** Số việc đang chờ shop */
  todo: {
    toConfirm: number;
    cancelRequested: number;
    toShip: number;
    returnsToAnswer: number;
    returnsToCheck: number;
    returnedParcels: number;
    unreadChats: number;
    unrepliedReviews: number;
    outOfStock: number;
    removedProducts: number;
  };
  sales: SalesFigures;
}

/** Phần marketplace của trang tổng quan quản trị (RPT-03): chỉ có phần admin được xem */
export interface AdminMarketOverview {
  /** Bộ quyền SYSTEM hoặc FINANCE */
  sales?: SalesFigures;
  /** Bộ quyền SYSTEM */
  platform?: {
    activeShops: number;
    suspendedShops: number;
    activeProducts: number;
    newShops: number;
  };
  /** Bộ quyền MODERATION */
  moderation?: { pendingBrands: number; removedProducts: number; removedReviews: number };
  /** Bộ quyền SUPPORT */
  support?: { incidents: number; returnsWaitingShop: number; disputedReturns: number };
}

const WEEK_MS = 7 * 86_400_000;

const sum = (list: DailyOperations[]): OrderFigure => ({
  orderCount: list.reduce((a, d) => a + d.orderCount, 0),
  orderValue: list.reduce((a, d) => a + d.orderValue, 0),
});

/** Trang tổng quan của shop và của sàn (RPT-03): chỉ đếm và cộng từ dữ liệu có sẵn */
@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
  ) {}

  async shop(user: AuthUser): Promise<ShopOverview> {
    const shopId = await this.reports.sellerShopId(user.id);
    const [shop, orders, returns, unread, unrepliedReviews, products, outOfStock, sales] =
      await Promise.all([
        this.prisma.shop.findUniqueOrThrow({
          where: { id: shopId },
          select: {
            ...POLICY_SELECT,
            id: true,
            name: true,
            status: true,
            ratingCount: true,
            ratingTotal: true,
            _count: { select: { followers: true } },
          },
        }),
        this.prisma.shopOrder.groupBy({
          by: ['status'],
          where: { shopId },
          _count: { _all: true },
        }),
        this.prisma.returnRequest.groupBy({
          by: ['status'],
          where: { shopId },
          _count: { _all: true },
        }),
        this.prisma.conversation.count({ where: { shopId, shopUnread: { gt: 0 } } }),
        this.prisma.review.count({ where: { shopId, sellerReply: null, removed: false } }),
        this.prisma.product.groupBy({
          by: ['status'],
          where: { shopId },
          _count: { _all: true },
        }),
        this.outOfStock(shopId),
        this.sales(shopId),
      ]);
    const order = countBy(orders);
    const ret = countBy(returns);
    const product = countBy(products);
    return {
      shop: {
        id: shop.id,
        name: shop.name ?? '',
        status: shop.status,
        vacation: vacationView(shop),
        ratingAvg: ratingAvg(shop.ratingTotal, shop.ratingCount),
        ratingCount: shop.ratingCount,
        followerCount: shop._count.followers,
        activeProducts: product('ACTIVE'),
      },
      todo: {
        toConfirm: order('TO_CONFIRM'),
        cancelRequested: order('CANCEL_REQUESTED'),
        toShip: order('CONFIRMED'),
        returnsToAnswer: ret('REQUESTED'),
        returnsToCheck: ret('RECEIVED'),
        returnedParcels: order('RETURNED'),
        unreadChats: unread,
        unrepliedReviews,
        outOfStock,
        removedProducts: product('REMOVED'),
      },
      sales,
    };
  }

  async admin(permissions: Permission[]): Promise<AdminMarketOverview> {
    const has = (...list: Permission[]) => list.some((p) => permissions.includes(p));
    const [sales, platform, moderation, support] = await Promise.all([
      has('SYSTEM', 'FINANCE') ? this.sales(null) : undefined,
      has('SYSTEM') ? this.platform() : undefined,
      has('MODERATION') ? this.moderation() : undefined,
      has('SUPPORT') ? this.support() : undefined,
    ]);
    return {
      ...(sales ? { sales } : {}),
      ...(platform ? { platform } : {}),
      ...(moderation ? { moderation } : {}),
      ...(support ? { support } : {}),
    };
  }

  private async sales(shopId: string | null): Promise<SalesFigures> {
    const { daily, topProducts } = await this.reports.recent(shopId);
    return {
      today: sum(daily.slice(-1)),
      yesterday: sum(daily.slice(-2, -1)),
      week: sum(daily.slice(-7)),
      previousWeek: sum(daily.slice(0, -7)),
      daily: daily.slice(-7),
      topProducts,
    };
  }

  private async platform(): Promise<AdminMarketOverview['platform']> {
    const [shops, activeProducts, newShops] = await Promise.all([
      this.prisma.shop.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.product.count({ where: { status: 'ACTIVE', shop: { status: 'ACTIVE' } } }),
      this.prisma.shop.count({
        where: {
          status: { in: ['ACTIVE', 'SUSPENDED'] },
          createdAt: { gte: new Date(Date.now() - WEEK_MS) },
        },
      }),
    ]);
    const shop = countBy(shops);
    return {
      activeShops: shop('ACTIVE'),
      suspendedShops: shop('SUSPENDED'),
      activeProducts,
      newShops,
    };
  }

  private async moderation(): Promise<AdminMarketOverview['moderation']> {
    const [pendingBrands, removedProducts, removedReviews] = await Promise.all([
      this.prisma.brand.count({ where: { status: 'PENDING' } }),
      this.prisma.product.count({ where: { status: 'REMOVED' } }),
      this.prisma.review.count({ where: { removed: true } }),
    ]);
    return { pendingBrands, removedProducts, removedReviews };
  }

  private async support(): Promise<AdminMarketOverview['support']> {
    const [incidents, returnsWaitingShop, disputedReturns] = await Promise.all([
      this.prisma.shopOrder.count({ where: { status: 'INCIDENT' } }),
      this.prisma.returnRequest.count({ where: { status: 'REQUESTED' } }),
      this.prisma.returnRequest.count({ where: { status: 'DISPUTED' } }),
    ]);
    return { incidents, returnsWaitingShop, disputedReturns };
  }

  /** Sản phẩm đang bán mà mọi phân loại đều hết hàng */
  private async outOfStock(shopId: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM products p
      WHERE p.shop_id = ${shopId}::uuid AND p.status = 'ACTIVE' AND NOT EXISTS (
        SELECT 1 FROM product_variants v
        WHERE v.product_id = p.id AND v.active AND v.stock > v.reserved
      )`;
    return num(row?.n);
  }
}

function countBy<S extends string>(
  groups: Array<{ status: S; _count: { _all: number } }>,
): (status: S) => number {
  const map = new Map(groups.map((g) => [g.status, g._count._all]));
  return (status) => map.get(status) ?? 0;
}
