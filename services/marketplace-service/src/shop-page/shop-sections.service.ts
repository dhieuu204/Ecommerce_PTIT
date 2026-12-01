import { Injectable } from '@nestjs/common';
import { AppError, type AuthUser } from '@san/nest-common';
import type { SectionType, Shop } from '../../generated/prisma';
import { CatalogService } from '../catalog/catalog.service';
import { assertUploadedImage } from '../common/content-rules';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import type { CreateSectionDto, UpdateSectionDto } from '../sections/dto/section.dto';
import { parseShopSectionConfig, sectionImages, SHOP_TYPES } from '../sections/section-config';
import {
  SectionEditor,
  type SectionScope,
  type SectionView,
} from '../sections/section-editor.service';
import type { SectionConfig } from '../sections/section-config';
import type { PublicSection } from '../sections/sections.service';
import { StorageService } from '../uploads/storage.service';
import { shopPagePrefix } from '../uploads/uploads.controller';
import { ShopGroupsService } from './shop-groups.service';

/** Danh mục có từ bao nhiêu sản phẩm thì bố cục mặc định có hàng riêng, và tối đa bao nhiêu hàng */
const CATEGORY_ROW_MIN = 3;
const CATEGORY_ROWS = 2;

/** Trang shop dạng khối do seller dựng (SHP-08). Khối chỉ hiện hàng của chính shop */
@Injectable()
export class ShopSectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
    private readonly editor: SectionEditor,
    private readonly groups: ShopGroupsService,
  ) {}

  // ----- công khai -----

  /** Các khối đang hiện của trang shop; shop không hoạt động thì rỗng */
  async publicList(shopId: string): Promise<PublicSection[]> {
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!shop || (shop.status !== 'ACTIVE' && shop.status !== 'SUSPENDED')) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy shop.');
    }
    if (shop.status !== 'ACTIVE') return [];
    const { sections } = await this.editor.current(this.scope(shop));
    const shown = sections.filter((s) => !s.hidden);
    return Promise.all(
      shown.map(async (s, i): Promise<PublicSection> => {
        const { productIds } = s.config;
        return {
          key: s.id ?? `mac-dinh-${i}`,
          type: s.type,
          title: s.title,
          config: s.config,
          ...(productIds?.length
            ? {
                products: (await this.catalog.activeCards(productIds)).filter(
                  (c) => c.shop.id === shop.id,
                ),
              }
            : {}),
        };
      }),
    );
  }

  // ----- người bán -----

  async list(user: AuthUser): Promise<{ customized: boolean; sections: SectionView[] }> {
    return this.editor.current(await this.mine(user));
  }

  async customize(user: AuthUser): Promise<void> {
    return this.editor.customize(await this.mine(user));
  }

  async reset(user: AuthUser): Promise<void> {
    return this.editor.reset(await this.mine(user));
  }

  async create(user: AuthUser, dto: CreateSectionDto): Promise<SectionView> {
    return this.editor.create(await this.mine(user), dto);
  }

  async update(user: AuthUser, id: string, dto: UpdateSectionDto): Promise<SectionView> {
    return this.editor.update(await this.mine(user), id, dto);
  }

  async reorder(user: AuthUser, ids: string[]): Promise<void> {
    return this.editor.reorder(await this.mine(user), ids);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    return this.editor.remove(await this.mine(user), id);
  }

  // ----- phần chung -----

  private async mine(user: AuthUser): Promise<SectionScope> {
    return this.scope(await requireSellerShop(this.prisma, user.id));
  }

  private scope(shop: Shop): SectionScope {
    return {
      shopId: shop.id,
      label: 'Trang shop',
      check: (type, raw) => this.check(shop, type, raw),
      defaults: () => this.defaults(shop),
    };
  }

  /** Chỉ các loại khối dùng được ở trang shop; hàng và nhóm phải của chính shop, ảnh do chủ shop tải lên */
  private async check(shop: Shop, type: SectionType, raw: unknown): Promise<SectionConfig> {
    if (!SHOP_TYPES.includes(type)) {
      throw new AppError(400, 'INVALID_SECTION_TYPE', 'Trang shop không dùng được loại khối này.');
    }
    const config = parseShopSectionConfig(type, raw);
    for (const url of sectionImages(config)) {
      assertUploadedImage(this.storage, url, shopPagePrefix(shop.ownerId));
    }
    const bad = (field: string, message: string) =>
      new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { [`config.${field}`]: message },
      });
    if (config.productIds?.length) {
      const found = await this.prisma.product.count({
        where: { id: { in: config.productIds }, shopId: shop.id },
      });
      if (found !== config.productIds.length) {
        throw bad('productIds', 'Có sản phẩm không thuộc shop của bạn.');
      }
    }
    if (config.groupId) {
      const found = await this.prisma.shopGroup.count({
        where: { id: config.groupId, shopId: shop.id },
      });
      if (!found) throw bad('groupId', 'Không tìm thấy nhóm hàng này.');
    }
    return config;
  }

  /** Bố cục khi chưa tùy chỉnh: voucher, danh mục, hàng ghim, các nhóm, bán chạy, mới về, vài danh mục */
  private async defaults(shop: Shop): Promise<SectionView[]> {
    const [groups, pinned, categories] = await Promise.all([
      this.groups.publicList(shop.id),
      this.prisma.product.count({
        where: { shopId: shop.id, status: 'ACTIVE', pinnedAt: { not: null } },
      }),
      this.prisma.product.groupBy({
        by: ['categoryId'],
        where: { shopId: shop.id, status: 'ACTIVE' },
        _count: true,
        orderBy: [{ _count: { categoryId: 'desc' } }, { categoryId: 'asc' }],
      }),
    ]);
    // Bỏ danh mục lớn nhất (hàng "Bán chạy nhất" phần lớn đã là danh mục đó)
    const rows = categories
      .slice(1)
      .filter((c) => c._count >= CATEGORY_ROW_MIN)
      .slice(0, CATEGORY_ROWS);
    const names = new Map(
      (
        await this.prisma.category.findMany({
          where: { id: { in: rows.map((r) => r.categoryId) } },
          select: { id: true, name: true },
        })
      ).map((c) => [c.id, c.name]),
    );
    const s = (
      type: SectionType,
      title: string | null = null,
      config: SectionConfig = {},
    ): SectionView => ({ id: null, type, title, config, hidden: false });
    return [
      s('VOUCHERS'),
      s('CATEGORIES'),
      ...(pinned > 0 ? [s('PRODUCTS', 'Sản phẩm nổi bật', { pinned: true, rows: 1 })] : []),
      ...groups.map((g) => s('PRODUCTS', g.name, { groupId: g.id, rows: 1 })),
      s('PRODUCTS', 'Bán chạy nhất', { sort: 'best_selling', rows: 1 }),
      s('PRODUCTS', 'Hàng mới về', { sort: 'newest', rows: 1 }),
      ...rows.map((r) =>
        s('PRODUCTS', names.get(r.categoryId) ?? null, {
          categoryId: r.categoryId,
          sort: 'best_selling',
          rows: 1,
        }),
      ),
    ];
  }
}
