import { Injectable } from '@nestjs/common';
import { AppError, type AuthUser } from '@san/nest-common';
import type { Prisma, Product, ProductVariant, Shop } from '../../generated/prisma';
import { displaySpecs, specsOf, templateOf } from '../catalog/specs';
import { buildXlsx, vnCell, type XlsxCell } from '../common/xlsx';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import type { BulkProductsDto } from './dto/product.dto';
import { assertPinRoom, lockPins } from './products.service';
import { requireSellerShop } from './seller-shop';

/** Kết quả thao tác hàng loạt: sản phẩm không làm được thì bỏ qua kèm lý do, các sản phẩm khác vẫn làm */
export interface BulkResult {
  updated: number;
  skipped: Array<{ id: string; name: string; reason: string }>;
}

type Tx = Prisma.TransactionClient;
type Row = Product & { variants: ProductVariant[] };

const STATUS_LABEL: Record<Product['status'], string> = {
  ACTIVE: 'Đang bán',
  HIDDEN: 'Đã ẩn',
  REMOVED: 'Bị gỡ',
};

/** Nhiều nhất bao nhiêu sản phẩm trong một file xuất */
const MAX_EXPORT_PRODUCTS = 5000;

/** Giá mới làm tròn tới nghìn đồng */
export function adjustedPrice(price: number, percent: number): number {
  return Math.round((price * (100 + percent)) / 100 / 1000) * 1000;
}

/** Thao tác hàng loạt và xuất Excel sản phẩm của shop (SHP-12) */
@Injectable()
export class ProductsBulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  async run(user: AuthUser, dto: BulkProductsDto): Promise<BulkResult> {
    const shop = await requireSellerShop(this.prisma, user.id);
    return this.prisma.$transaction(
      async (tx) => {
        // Khóa sản phẩm theo thứ tự cố định: hai lượt cùng lúc chạy lần lượt, không khóa chéo
        await tx.$queryRaw`
          SELECT id FROM products
          WHERE id::text = ANY(${dto.ids}::text[]) AND shop_id = ${shop.id}::uuid
          ORDER BY id FOR UPDATE`;
        const rows = await tx.product.findMany({
          where: { id: { in: dto.ids }, shopId: shop.id },
          include: { variants: { where: { active: true } } },
        });
        if (rows.length !== dto.ids.length) {
          throw new AppError(404, 'NOT_FOUND', 'Có sản phẩm không thuộc shop, bạn tải lại trang.');
        }
        switch (dto.action) {
          case 'SHOW':
          case 'HIDE':
            return this.setStatus(tx, rows, dto.action === 'SHOW' ? 'ACTIVE' : 'HIDDEN');
          case 'PIN':
          case 'UNPIN':
            return this.setPinned(tx, shop, rows, dto.action === 'PIN');
          case 'ADD_TO_GROUP':
            return this.addToGroup(tx, shop, rows, dto);
          case 'PRICE':
            return this.changePrice(tx, rows, dto.percent);
        }
      },
      { timeout: 30_000 },
    );
  }

  private async setStatus(tx: Tx, rows: Row[], status: 'ACTIVE' | 'HIDDEN'): Promise<BulkResult> {
    const removed = rows.filter((p) => p.status === 'REMOVED');
    const change = rows.filter((p) => p.status !== 'REMOVED' && p.status !== status);
    await tx.product.updateMany({
      where: { id: { in: change.map((p) => p.id) } },
      data: { status },
    });
    return {
      updated: rows.length - removed.length,
      skipped: removed.map((p) => skip(p, 'Đã bị sàn gỡ')),
    };
  }

  private async setPinned(tx: Tx, shop: Shop, rows: Row[], pinned: boolean): Promise<BulkResult> {
    await lockPins(tx, shop.id);
    const change = rows.filter((p) => (p.pinnedAt !== null) !== pinned);
    if (pinned) await assertPinRoom(tx, shop.id, change.length);
    // updatedAt giữ nguyên: ghim không phải sửa sản phẩm
    for (const p of change) {
      await tx.product.update({
        where: { id: p.id },
        data: { pinnedAt: pinned ? new Date() : null, updatedAt: p.updatedAt },
      });
    }
    return { updated: rows.length, skipped: [] };
  }

  private async addToGroup(
    tx: Tx,
    shop: Shop,
    rows: Row[],
    dto: BulkProductsDto,
  ): Promise<BulkResult> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shop-groups:${shop.id}`}))`;
    const group = dto.groupId
      ? await tx.shopGroup.findFirst({ where: { id: dto.groupId, shopId: shop.id } })
      : null;
    if (!group) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { groupId: 'Vui lòng chọn nhóm hàng.' },
      });
    }
    const productIds = [...new Set([...group.productIds, ...dto.ids])];
    if (productIds.length > 200) {
      throw new AppError(409, 'GROUP_FULL', 'Mỗi nhóm tối đa 200 sản phẩm.');
    }
    await tx.shopGroup.update({ where: { id: group.id }, data: { productIds } });
    return { updated: rows.length, skipped: [] };
  }

  /** Tăng/giảm giá mọi phân loại theo %; ra ngoài khoảng giá cho phép thì bỏ qua cả sản phẩm */
  private async changePrice(tx: Tx, rows: Row[], percent: number | undefined): Promise<BulkResult> {
    if (!percent) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { percent: 'Nhập phần trăm khác 0.' },
      });
    }
    const { priceMin, priceMax } = this.config;
    const result: BulkResult = { updated: 0, skipped: [] };
    for (const p of rows) {
      const prices = p.variants.map((v) => adjustedPrice(v.price, percent));
      if (prices.length === 0 || prices.some((x) => x < priceMin || x > priceMax)) {
        result.skipped.push(skip(p, 'Giá mới ngoài khoảng cho phép'));
        continue;
      }
      for (const [i, v] of p.variants.entries()) {
        const price = prices[i]!;
        await tx.productVariant.update({
          where: { id: v.id },
          data: {
            price,
            // Giá gốc phải lớn hơn giá bán, không còn lớn hơn thì bỏ
            originalPrice: v.originalPrice !== null && v.originalPrice > price ? undefined : null,
          },
        });
      }
      await tx.product.update({
        where: { id: p.id },
        data: { minPrice: Math.min(...prices), maxPrice: Math.max(...prices) },
      });
      result.updated++;
    }
    return result;
  }

  /** Xuất Excel: mỗi phân loại đang bán một dòng */
  async export(user: AuthUser): Promise<Buffer> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const where = { shopId: shop.id };
    if ((await this.prisma.product.count({ where })) > MAX_EXPORT_PRODUCTS) {
      throw new AppError(
        409,
        'TOO_MANY_ROWS',
        `Chỉ xuất được tối đa ${MAX_EXPORT_PRODUCTS.toLocaleString('vi-VN')} sản phẩm.`,
      );
    }
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: {
        variants: { where: { active: true }, orderBy: { sort: 'asc' } },
        category: { include: { parent: true } },
        brand: true,
      },
    });
    const data = rows.flatMap((p) =>
      p.variants.map((v): XlsxCell[] => [
        p.name,
        [p.category.parent?.name, p.category.name].filter(Boolean).join(' › '),
        p.brand?.name,
        [v.option1Value, v.option2Value].filter(Boolean).join(' / '),
        v.price,
        v.originalPrice,
        v.stock,
        v.reserved,
        v.stock - v.reserved,
        p.soldCount,
        STATUS_LABEL[p.status],
        p.weight,
        displaySpecs(specsOf(p.specs), templateOf(p.category))
          .map((s) => `${s.label}: ${s.value}`)
          .join('; '),
        vnCell(p.createdAt),
        vnCell(p.updatedAt),
      ]),
    );
    return buildXlsx(
      'Sản phẩm',
      [
        { header: 'Tên sản phẩm', width: 45 },
        { header: 'Danh mục', width: 26 },
        { header: 'Thương hiệu', width: 14 },
        { header: 'Phân loại', width: 22 },
        { header: 'Giá bán (đ)', width: 14 },
        { header: 'Giá gốc (đ)', width: 14 },
        { header: 'Tồn kho', width: 10 },
        { header: 'Đang giữ cho đơn', width: 16 },
        { header: 'Còn bán được', width: 13 },
        { header: 'Đã bán (cả sản phẩm)', width: 19 },
        { header: 'Trạng thái', width: 12 },
        { header: 'Khối lượng (g)', width: 14 },
        { header: 'Thông số', width: 50 },
        { header: 'Ngày đăng', width: 17 },
        { header: 'Sửa lần cuối', width: 17 },
      ],
      data,
    );
  }
}

const skip = (p: Row, reason: string) => ({ id: p.id, name: p.name, reason });
