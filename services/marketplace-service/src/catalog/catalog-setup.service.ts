import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma';
import { ensureDefaultBrands } from '../brands/default-brands';
import { CATEGORY_DEFAULTS } from '../categories/default-specs';
import { PrismaService } from '../prisma.service';
import { brandOf, foldText, words } from './search/parse-query';
import { specsFromDescription, templateOf } from './specs';

/** Khóa đánh dấu đã chuyển dữ liệu (bảng site_contents) */
const DONE_KEY = 'catalog_specs';

export interface CatalogSetupResult {
  categories: number;
  specs: number;
  brands: number;
}

/**
 * Chuyển dữ liệu một lần khi lên bản có thương hiệu và thông số (CAT-05, CAT-06): tạo hãng mặc định, mẫu thông số
 * cho danh mục mẫu, chép "Thông số nổi bật" trong mô tả sang cột `specs`, gắn hãng theo tên. Chỉ điền chỗ còn
 * trống, không sửa mô tả, không đè thứ admin hay seller đã đặt.
 */
@Injectable()
export class CatalogSetup implements OnApplicationBootstrap {
  private readonly logger = new Logger('Chuyển dữ liệu danh mục');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const r = await this.run();
      if (r) {
        this.logger.log(
          `Đã đặt mẫu cho ${r.categories} danh mục, chép thông số của ${r.specs} sản phẩm, gắn hãng cho ${r.brands} sản phẩm.`,
        );
      }
    } catch (e) {
      // Cả lượt nằm trong một giao dịch: lỗi thì không đổi gì, lần khởi động sau làm lại
      this.logger.error(`Chưa chuyển được dữ liệu danh mục: ${(e as Error).message}`);
    }
  }

  /** null: đã làm rồi */
  run(): Promise<CatalogSetupResult | null> {
    return this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.siteContent.createMany({
          data: [{ key: DONE_KEY, value: { done: true } }],
          skipDuplicates: true,
        });
        if (count === 0) return null;
        await ensureDefaultBrands(tx);
        const categories = await this.fillCategories(tx);
        return { categories, ...(await this.fillProducts(tx)) };
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
  }

  private async fillCategories(tx: Prisma.TransactionClient): Promise<number> {
    let filled = 0;
    const rows = await tx.category.findMany({
      where: { slug: { in: Object.keys(CATEGORY_DEFAULTS) } },
    });
    for (const c of rows) {
      const d = CATEGORY_DEFAULTS[c.slug]!;
      const empty = (v: Prisma.JsonValue) => !Array.isArray(v) || v.length === 0;
      const data: Prisma.CategoryUpdateInput = {
        ...(d.imageUrl && !c.imageUrl ? { imageUrl: d.imageUrl } : {}),
        ...(d.specTemplate && empty(c.specTemplate)
          ? { specTemplate: d.specTemplate as unknown as Prisma.InputJsonArray }
          : {}),
        ...(d.priceRanges && empty(c.priceRanges)
          ? { priceRanges: d.priceRanges as unknown as Prisma.InputJsonArray }
          : {}),
      };
      if (Object.keys(data).length === 0) continue;
      await tx.category.update({ where: { id: c.id }, data });
      filled++;
    }
    return filled;
  }

  private async fillProducts(
    tx: Prisma.TransactionClient,
  ): Promise<{ specs: number; brands: number }> {
    const brands = await tx.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    });
    const entries = brands.map((b) => ({ key: b.slug, label: b.name, words: b.keywords }));
    const idOf = new Map(brands.map((b) => [b.slug, b.id]));
    const products = await tx.product.findMany({
      select: {
        id: true,
        name: true,
        description: true,
        specs: true,
        brandId: true,
        updatedAt: true,
        category: { include: { parent: true } },
      },
    });
    const result = { specs: 0, brands: 0 };
    for (const p of products) {
      const hasSpecs = Array.isArray(p.specs) && p.specs.length > 0;
      const specs = hasSpecs ? [] : specsFromDescription(p.description, templateOf(p.category));
      const brand = p.brandId ? null : brandOf(words(foldText(p.name)), entries);
      const brandId = brand && idOf.get(brand.key);
      if (specs.length === 0 && !brandId) continue;
      await tx.product.update({
        where: { id: p.id },
        data: {
          ...(specs.length > 0 ? { specs: specs as unknown as Prisma.InputJsonArray } : {}),
          ...(brandId ? { brandId } : {}),
          // Không phải seller sửa: giữ thứ tự "mới sửa" ở Kênh người bán
          updatedAt: p.updatedAt,
        },
      });
      if (specs.length > 0) result.specs++;
      if (brandId) result.brands++;
    }
    return result;
  }
}
