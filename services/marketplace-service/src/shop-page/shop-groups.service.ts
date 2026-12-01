import { Injectable } from '@nestjs/common';
import { AppError, type AuthUser } from '@san/nest-common';
import type { Prisma, ProductStatus, ShopGroup } from '../../generated/prisma';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import type { CreateGroupDto, UpdateGroupDto } from './dto/shop-page.dto';

/** Nhóm hàng ở Kênh người bán */
export interface SellerGroup {
  id: string;
  name: string;
  /** Theo thứ tự shop xếp, gồm cả hàng đang ẩn */
  products: Array<{ id: string; name: string; image: string | null; status: ProductStatus }>;
  hidden: boolean;
}

/** Nhóm hàng hiện cho người mua */
export interface PublicGroup {
  id: string;
  name: string;
  /** Số sản phẩm đang bán */
  productCount: number;
}

const MAX_GROUPS = 30;

const ORDER: Prisma.ShopGroupOrderByWithRelationInput[] = [
  { sort: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm hàng.');

type Tx = Prisma.TransactionClient;

/** Nhóm hàng riêng của shop (SHP-08), khác danh mục của sàn */
@Injectable()
export class ShopGroupsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser): Promise<SellerGroup[]> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const rows = await this.prisma.shopGroup.findMany({
      where: { shopId: shop.id },
      orderBy: ORDER,
    });
    return this.views(rows);
  }

  async create(user: AuthUser, dto: CreateGroupDto): Promise<SellerGroup> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, shop.id);
      await this.checkProducts(tx, shop.id, dto.productIds ?? []);
      const rows = await tx.shopGroup.findMany({ where: { shopId: shop.id } });
      if (rows.length >= MAX_GROUPS) {
        throw new AppError(409, 'TOO_MANY_GROUPS', `Mỗi shop tối đa ${MAX_GROUPS} nhóm hàng.`);
      }
      this.checkName(rows, dto.name);
      return tx.shopGroup.create({
        data: {
          shopId: shop.id,
          name: dto.name,
          productIds: dto.productIds ?? [],
          hidden: dto.hidden ?? false,
          sort: Math.max(0, ...rows.map((r) => r.sort)) + 10,
        },
      });
    });
    return (await this.views([row]))[0]!;
  }

  async update(user: AuthUser, id: string, dto: UpdateGroupDto): Promise<SellerGroup> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, shop.id);
      const rows = await tx.shopGroup.findMany({ where: { shopId: shop.id } });
      if (!rows.some((r) => r.id === id)) throw notFound();
      if (dto.name != null) {
        this.checkName(
          rows.filter((r) => r.id !== id),
          dto.name,
        );
      }
      if (dto.productIds) await this.checkProducts(tx, shop.id, dto.productIds);
      return tx.shopGroup.update({
        where: { id },
        data: {
          name: dto.name ?? undefined,
          productIds: dto.productIds ?? undefined,
          hidden: dto.hidden ?? undefined,
        },
      });
    });
    return (await this.views([row]))[0]!;
  }

  async reorder(user: AuthUser, ids: string[]): Promise<void> {
    const shop = await requireSellerShop(this.prisma, user.id);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, shop.id);
      const rows = await tx.shopGroup.findMany({ where: { shopId: shop.id } });
      if (rows.length !== ids.length || !rows.every((r) => ids.includes(r.id))) {
        throw new AppError(409, 'GROUPS_CHANGED', 'Danh sách nhóm vừa thay đổi, bạn tải lại.');
      }
      for (const [i, id] of ids.entries()) {
        await tx.shopGroup.update({ where: { id }, data: { sort: (i + 1) * 10 } });
      }
    });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const { count } = await this.prisma.shopGroup.deleteMany({ where: { id, shopId: shop.id } });
    if (count === 0) throw notFound();
  }

  /** Nhóm đang hiện có hàng bán; shop không hoạt động thì rỗng (gọi từ trang shop) */
  async publicList(shopId: string): Promise<PublicGroup[]> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string; name: string; count: number }>>`
      SELECT g.id, g.name, count(p.id)::int AS count
      FROM shop_groups g
      JOIN shops s ON s.id = g.shop_id AND s.status = 'ACTIVE'
      JOIN products p ON p.id = ANY(g.product_ids) AND p.shop_id = g.shop_id AND p.status = 'ACTIVE'
      WHERE g.shop_id = ${shopId}::uuid AND NOT g.hidden
      GROUP BY g.id
      ORDER BY g.sort, g.created_at, g.id`;
    return rows.map((r) => ({ id: r.id, name: r.name, productCount: r.count }));
  }

  // ----- phần chung -----

  private async views(rows: ShopGroup[]): Promise<SellerGroup[]> {
    const products = await this.prisma.product.findMany({
      where: { id: { in: [...new Set(rows.flatMap((r) => r.productIds))] } },
      select: {
        id: true,
        name: true,
        status: true,
        images: { select: { url: true, option1Value: true }, orderBy: { sort: 'asc' } },
      },
    });
    const byId = new Map(
      products.map((p) => [
        p.id,
        {
          id: p.id,
          name: p.name,
          image: (p.images.find((i) => i.option1Value === null) ?? p.images[0])?.url ?? null,
          status: p.status,
        },
      ]),
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      products: r.productIds.flatMap((id) => byId.get(id) ?? []),
      hidden: r.hidden,
    }));
  }

  private checkName(others: ShopGroup[], name: string): void {
    const key = name.toLowerCase();
    if (others.some((r) => r.name.toLowerCase() === key)) {
      throw new AppError(409, 'GROUP_EXISTS', 'Shop đã có nhóm hàng tên này.');
    }
  }

  private async checkProducts(tx: Tx, shopId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const found = await tx.product.count({ where: { id: { in: ids }, shopId } });
    if (found !== ids.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { productIds: 'Có sản phẩm không thuộc shop của bạn.' },
      });
    }
  }

  private async lock(tx: Tx, shopId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shop-groups:${shopId}`}))`;
  }
}
