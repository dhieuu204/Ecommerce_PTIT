import { Injectable } from '@nestjs/common';
import { AppError, skipTake, toPage } from '@san/nest-common';
import type { Page } from '@san/shared';
import { buyerFaces, type BuyerFace } from '../buyer-profiles/buyer-profiles';
import { containsPattern } from '../common/like';
import { PrismaService } from '../prisma.service';
import { ratingAvg } from '../reviews/rating';
import { Prisma } from '../../generated/prisma';
import type { AdminProductsQuery, AdminReviewsQuery } from './dto/content-admin.dto';

/** Một dòng trong danh sách sản phẩm của admin (MOD-02) */
export interface AdminProductRow {
  id: string;
  name: string;
  image: string | null;
  status: 'ACTIVE' | 'HIDDEN' | 'REMOVED';
  removedReason: string | null;
  shop: { id: string; name: string; ownerId: string; status: string };
  category: string;
  brand: string | null;
  minPrice: number;
  maxPrice: number;
  /** Tổng số còn bán được của các phân loại */
  available: number;
  soldCount: number;
  ratingAvg: number | null;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Chi tiết sản phẩm cho admin, kể cả sản phẩm đang ẩn hoặc bị gỡ */
export interface AdminProductDetail extends AdminProductRow {
  description: string;
  images: string[];
  specs: Array<{ label: string; value: string }>;
  variants: Array<{ name: string; price: number; stock: number; active: boolean }>;
  moderatedAt: Date | null;
}

/** Một đánh giá trong trang kiểm duyệt (MOD-03) */
export interface AdminReviewRow {
  id: string;
  rating: number;
  content: string;
  images: string[];
  variantName: string;
  edited: boolean;
  removed: boolean;
  removedReason: string | null;
  sellerReply: string | null;
  buyer: { id: string; name: string; avatarUrl: string | null };
  product: { id: string; name: string; image: string | null };
  shop: { id: string; name: string; ownerId: string };
  shopOrderCode: string;
  createdAt: Date;
}

export interface AdminProductPage extends Page<AdminProductRow> {
  /** Số sản phẩm theo trạng thái (cùng bộ lọc, bỏ lọc trạng thái) */
  counts: Record<'ACTIVE' | 'HIDDEN' | 'REMOVED', number>;
}

const PRODUCT_INCLUDE = {
  shop: { select: { id: true, name: true, ownerId: true, status: true } },
  category: { select: { name: true } },
  brand: { select: { name: true } },
  images: {
    select: { url: true, option1Value: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
  },
  variants: { orderBy: [{ sort: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.ProductInclude;
type ProductRow = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

const REVIEW_INCLUDE = {
  product: { select: { id: true, name: true } },
  shop: { select: { id: true, name: true, ownerId: true } },
  orderItem: { select: { image: true, variantName: true, shopOrder: { select: { code: true } } } },
} satisfies Prisma.ReviewInclude;
type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof REVIEW_INCLUDE }>;

/**
 * Admin kiểm duyệt xem mọi sản phẩm (MOD-02) và mọi đánh giá (MOD-03), không cần có báo cáo. Ở đây chỉ đọc;
 * gỡ/khôi phục là quyết định của approval-service.
 */
@Injectable()
export class ContentAdminService {
  constructor(private readonly prisma: PrismaService) {}

  // ===== Sản phẩm =====

  async products(q: AdminProductsQuery): Promise<AdminProductPage> {
    const base: Prisma.ProductWhereInput = {
      ...(q.shopId ? { shopId: q.shopId } : {}),
      ...(q.categoryId
        ? { OR: [{ categoryId: q.categoryId }, { category: { parentId: q.categoryId } }] }
        : {}),
      ...(q.q ? { id: { in: await this.searchProducts(q.q) } } : {}),
    };
    const where = q.status ? { ...base, status: q.status } : base;
    const [rows, groups] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.product.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);
    const counts = { ACTIVE: 0, HIDDEN: 0, REMOVED: 0 };
    for (const g of groups) counts[g.status] = g._count._all;
    const total = q.status ? counts[q.status] : counts.ACTIVE + counts.HIDDEN + counts.REMOVED;
    return { ...toPage(rows.map(productRow), total, q), counts };
  }

  async product(productId: string): Promise<AdminProductDetail> {
    const p = await this.prisma.product.findUnique({
      where: { id: productId },
      include: PRODUCT_INCLUDE,
    });
    if (!p) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm.');
    const specs = (p.specs ?? []) as unknown as Array<{ label: string; value: string }>;
    return {
      ...productRow(p),
      description: p.description,
      images: p.images.map((i) => i.url),
      specs: specs.map((s) => ({ label: s.label, value: s.value })),
      variants: p.variants.map((v) => ({
        name: [v.option1Value, v.option2Value].filter(Boolean).join(', '),
        price: v.price,
        stock: v.stock,
        active: v.active,
      })),
      moderatedAt: p.moderatedAt,
    };
  }

  /** Mã sản phẩm có tên hoặc tên shop chứa từ khóa, không phân biệt dấu (tối đa 2.000) */
  private async searchProducts(text: string): Promise<string[]> {
    const like = containsPattern(text);
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p.id FROM products p JOIN shops s ON s.id = p.shop_id
      WHERE f_unaccent(lower(p.name)) LIKE f_unaccent(${like})
        OR f_unaccent(lower(coalesce(s.name, ''))) LIKE f_unaccent(${like})
      LIMIT 2000`;
    return rows.map((r) => r.id);
  }

  // ===== Đánh giá =====

  async reviews(q: AdminReviewsQuery): Promise<Page<AdminReviewRow>> {
    const where: Prisma.ReviewWhereInput = {
      ...(q.rating ? { rating: q.rating } : {}),
      ...(q.removed !== undefined ? { removed: q.removed } : {}),
      ...(q.withImages ? { images: { isEmpty: false } } : {}),
      ...(q.productId ? { productId: q.productId } : {}),
      ...(q.shopId ? { shopId: q.shopId } : {}),
      ...(q.q ? { id: { in: await this.searchReviews(q.q) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: REVIEW_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.review.count({ where }),
    ]);
    const faces = await buyerFaces(
      this.prisma,
      rows.map((r) => r.buyerId),
    );
    return toPage(
      rows.map((r) => reviewRow(r, faces)),
      total,
      q,
    );
  }

  async review(reviewId: string): Promise<AdminReviewRow> {
    const r = await this.prisma.review.findUnique({
      where: { id: reviewId },
      include: REVIEW_INCLUDE,
    });
    if (!r) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đánh giá.');
    return reviewRow(r, await buyerFaces(this.prisma, [r.buyerId]));
  }

  private async searchReviews(text: string): Promise<string[]> {
    const like = containsPattern(text);
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT r.id FROM reviews r
      JOIN products p ON p.id = r.product_id
      JOIN shops s ON s.id = r.shop_id
      WHERE f_unaccent(lower(r.content)) LIKE f_unaccent(${like})
        OR f_unaccent(lower(r.buyer_name)) LIKE f_unaccent(${like})
        OR f_unaccent(lower(p.name)) LIKE f_unaccent(${like})
        OR f_unaccent(lower(coalesce(s.name, ''))) LIKE f_unaccent(${like})
      LIMIT 2000`;
    return rows.map((r) => r.id);
  }
}

function productRow(p: ProductRow): AdminProductRow {
  const image = p.images.find((i) => i.option1Value === null) ?? p.images[0];
  return {
    id: p.id,
    name: p.name,
    image: image?.url ?? null,
    status: p.status,
    removedReason: p.removedReason,
    shop: {
      id: p.shop.id,
      name: p.shop.name ?? '',
      ownerId: p.shop.ownerId,
      status: p.shop.status,
    },
    category: p.category.name,
    brand: p.brand?.name ?? null,
    minPrice: p.minPrice,
    maxPrice: p.maxPrice,
    available: p.variants
      .filter((v) => v.active)
      .reduce((a, v) => a + Math.max(0, v.stock - v.reserved), 0),
    soldCount: p.soldCount,
    ratingAvg: ratingAvg(p.ratingTotal, p.ratingCount),
    ratingCount: p.ratingCount,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** Admin thấy tên đầy đủ của người viết */
function reviewRow(r: ReviewRow, faces: Map<string, BuyerFace>): AdminReviewRow {
  return {
    id: r.id,
    rating: r.rating,
    content: r.content,
    images: r.images,
    variantName: r.orderItem.variantName,
    edited: r.edited,
    removed: r.removed,
    removedReason: r.removedReason,
    sellerReply: r.sellerReply,
    buyer: {
      id: r.buyerId,
      name: r.buyerName,
      avatarUrl: faces.get(r.buyerId)?.avatarUrl ?? null,
    },
    product: { id: r.product.id, name: r.product.name, image: r.orderItem.image },
    shop: { id: r.shop.id, name: r.shop.name ?? '', ownerId: r.shop.ownerId },
    shopOrderCode: r.orderItem.shopOrder.code,
    createdAt: r.createdAt,
  };
}
