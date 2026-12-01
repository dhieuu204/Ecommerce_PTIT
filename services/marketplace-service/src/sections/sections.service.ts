import { Injectable } from '@nestjs/common';
import { writeAudit, type AuthUser } from '@san/nest-common';
import type { SectionType } from '../../generated/prisma';
import { CatalogService, type ProductCard, type ShopSummary } from '../catalog/catalog.service';
import { assertUploadedImage } from '../common/content-rules';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import type { CreateSectionDto, UpdateSectionDto } from './dto/section.dto';
import { parseSectionConfig, sectionImages, type SectionConfig } from './section-config';
import { SectionEditor, type SectionScope, type SectionView } from './section-editor.service';

/** Một khối trên trang; hàng và shop tự chọn đã nạp sẵn, chỉ gồm thứ còn đang bán */
export interface PublicSection {
  key: string;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  products?: ProductCard[];
  shops?: ShopSummary[];
}

/** Trang chủ dạng khối (ADM-04): bố cục mặc định tính theo danh mục admin đang xếp, không gắn cứng tên danh mục */
@Injectable()
export class SectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
    private readonly editor: SectionEditor,
  ) {}

  // ----- công khai -----

  async home(): Promise<PublicSection[]> {
    const { sections } = await this.editor.current(this.scope());
    return Promise.all(
      sections.filter((s) => !s.hidden).map((s, i) => this.resolve(s, s.id ?? `mac-dinh-${i}`)),
    );
  }

  /** Nạp hàng và shop tự chọn (chỉ thứ còn bán, giữ thứ tự) */
  private async resolve(s: SectionView, key: string): Promise<PublicSection> {
    const { productIds, shopIds } = s.config;
    const out: PublicSection = { key, type: s.type, title: s.title, config: s.config };
    if (productIds?.length) out.products = await this.catalog.activeCards(productIds);
    if (shopIds?.length) {
      const page = await this.catalog.shops({ page: 1, pageSize: 20, ids: shopIds });
      out.shops = shopIds.flatMap((id) => page.items.filter((x) => x.id === id));
    }
    return out;
  }

  // ----- admin -----

  adminList(): Promise<{ customized: boolean; sections: SectionView[] }> {
    return this.editor.current(this.scope());
  }

  customize(admin: AuthUser): Promise<void> {
    return this.editor.customize(this.scope(admin));
  }

  reset(admin: AuthUser): Promise<void> {
    return this.editor.reset(this.scope(admin));
  }

  create(admin: AuthUser, dto: CreateSectionDto): Promise<SectionView> {
    return this.editor.create(this.scope(admin), dto);
  }

  update(admin: AuthUser, id: string, dto: UpdateSectionDto): Promise<SectionView> {
    return this.editor.update(this.scope(admin), id, dto);
  }

  reorder(admin: AuthUser, ids: string[]): Promise<void> {
    return this.editor.reorder(this.scope(admin), ids);
  }

  remove(admin: AuthUser, id: string): Promise<void> {
    return this.editor.remove(this.scope(admin), id);
  }

  // ----- phần chung -----

  private scope(admin?: AuthUser): SectionScope {
    return {
      shopId: null,
      label: 'Trang chủ',
      check: (type, raw) => {
        const config = parseSectionConfig(type, raw);
        for (const url of sectionImages(config)) assertUploadedImage(this.storage, url);
        return config;
      },
      defaults: () => this.defaults(),
      audit: async (tx, action, id, data) => {
        if (!admin) return;
        await writeAudit(tx, {
          actor: admin,
          action,
          targetType: 'PAGE_SECTION',
          targetId: id ?? 'home',
          ...data,
        });
      },
    };
  }

  /** Bố cục khi chưa ai tùy chỉnh: khu nổi bật lấy 2 danh mục đầu theo thứ tự admin xếp */
  private async defaults(): Promise<SectionView[]> {
    const [first, second] = await this.prisma.category.findMany({
      where: { parentId: null, hidden: false },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
      take: 2,
    });
    const s = (
      type: SectionType,
      title: string | null = null,
      config: SectionConfig = {},
    ): SectionView => ({ id: null, type, title, config, hidden: false });
    return [
      s('HERO'),
      s('VOUCHERS', 'Mã giảm giá'),
      s('CATEGORIES', 'Mua theo danh mục'),
      s('SHOPS', 'Gian hàng trên sàn', { limit: 10 }),
      ...(first
        ? [
            s('PRODUCTS', `${first.name} nổi bật`, {
              categoryId: first.id,
              sort: 'best_selling',
              rows: 1,
            }),
          ]
        : []),
      s('FLASH_SALE'),
      s('SPOTLIGHT'),
      ...(second ? [s('PROMO_PRODUCTS', `${second.name} nổi bật`, { categoryId: second.id })] : []),
      s('FEATURED_SHOPS'),
      s('PRODUCTS', 'Hàng mới về', { sort: 'newest', rows: 2 }),
    ];
  }
}
