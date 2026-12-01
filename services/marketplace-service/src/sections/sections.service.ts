import { Injectable } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import type { PageSection, Prisma, SectionType } from '../../generated/prisma';
import { CatalogService, type ProductCard, type ShopSummary } from '../catalog/catalog.service';
import { assertUploadedImage } from '../common/content-rules';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import type { CreateSectionDto, UpdateSectionDto } from './dto/section.dto';
import {
  parseSectionConfig,
  sectionImages,
  SINGLE_TYPES,
  type SectionConfig,
} from './section-config';

/** Một khối ở trang admin */
export interface SectionView {
  /** Trống: khối của bố cục mặc định, chưa lưu */
  id: string | null;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  hidden: boolean;
}

/** Một khối trên trang chủ; hàng và shop tự chọn đã nạp sẵn, chỉ gồm thứ còn đang bán */
export interface PublicSection {
  key: string;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  products?: ProductCard[];
  shops?: ShopSummary[];
}

/** Một trang tối đa bao nhiêu khối */
const MAX_SECTIONS = 30;

const ORDER: Prisma.PageSectionOrderByWithRelationInput[] = [
  { sort: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy khối.');

type Tx = Prisma.TransactionClient;

/**
 * Trang chủ dạng khối (ADM-04). Chưa tùy chỉnh thì dùng bố cục mặc định: tính theo danh mục admin đang xếp, không
 * gắn cứng tên danh mục. Bấm "Bắt đầu tùy chỉnh" thì chép bố cục mặc định thành dữ liệu rồi sửa tùy ý.
 */
@Injectable()
export class SectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
  ) {}

  // ----- công khai -----

  async home(): Promise<PublicSection[]> {
    const rows = await this.rows();
    const list = rows.length > 0 ? rows.map((r) => this.view(r)) : await this.defaults();
    return Promise.all(
      list.filter((s) => !s.hidden).map((s, i) => this.resolve(s, s.id ?? `mac-dinh-${i}`)),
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

  async adminList(): Promise<{ customized: boolean; sections: SectionView[] }> {
    const rows = await this.rows();
    return rows.length > 0
      ? { customized: true, sections: rows.map((r) => this.view(r)) }
      : { customized: false, sections: await this.defaults() };
  }

  /** Chép bố cục mặc định thành dữ liệu để bắt đầu sửa */
  async customize(admin: AuthUser): Promise<void> {
    const defaults = await this.defaults();
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      if (await tx.pageSection.count({ where: { shopId: null } })) {
        throw new AppError(409, 'ALREADY_CUSTOMIZED', 'Trang chủ đã được tùy chỉnh, bạn tải lại.');
      }
      await tx.pageSection.createMany({
        data: defaults.map((s, i) => ({
          type: s.type,
          title: s.title,
          config: s.config as Prisma.InputJsonObject,
          sort: (i + 1) * 10,
        })),
      });
      await this.audit(tx, admin, 'CUSTOMIZE_HOME', null, { after: { sections: defaults.length } });
    });
  }

  /** Bỏ mọi tùy chỉnh, quay về bố cục mặc định. Nhật ký giữ lại bố cục vừa bỏ */
  async reset(admin: AuthUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const rows = await tx.pageSection.findMany({ where: { shopId: null }, orderBy: ORDER });
      if (rows.length === 0) return;
      await tx.pageSection.deleteMany({ where: { shopId: null } });
      await this.audit(tx, admin, 'RESET_HOME', null, {
        before: { sections: rows.map((r) => this.auditFields(r)) },
      });
    });
  }

  async create(admin: AuthUser, dto: CreateSectionDto): Promise<SectionView> {
    const config = this.check(dto.type, dto.config);
    const created = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const rows = await this.customizedRows(tx);
      if (rows.length >= MAX_SECTIONS) {
        throw new AppError(
          409,
          'TOO_MANY_SECTIONS',
          `Trang chủ có tối đa ${MAX_SECTIONS} khối, hãy bỏ bớt khối không dùng.`,
        );
      }
      if (SINGLE_TYPES.includes(dto.type) && rows.some((r) => r.type === dto.type)) {
        throw new AppError(
          409,
          'SECTION_EXISTS',
          'Trang chủ đã có khối này, hãy sửa khối đang có.',
        );
      }
      const row = await tx.pageSection.create({
        data: {
          type: dto.type,
          title: dto.title ?? null,
          config: config as Prisma.InputJsonObject,
          hidden: dto.hidden ?? false,
          sort: Math.max(0, ...rows.map((r) => r.sort)) + 10,
        },
      });
      await this.audit(tx, admin, 'CREATE_SECTION', row.id, { after: this.auditFields(row) });
      return row;
    });
    return this.view(created);
  }

  async update(admin: AuthUser, id: string, dto: UpdateSectionDto): Promise<SectionView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.pageSection.findFirst({ where: { id, shopId: null } });
      if (!before) throw notFound();
      const config = dto.config === undefined ? undefined : this.check(before.type, dto.config);
      const after = await tx.pageSection.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.hidden != null ? { hidden: dto.hidden } : {}),
          ...(config ? { config: config as Prisma.InputJsonObject } : {}),
        },
      });
      const [a, b] = [this.auditFields(before), this.auditFields(after)];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        await this.audit(tx, admin, 'UPDATE_SECTION', id, { before: a, after: b });
      }
      return after;
    });
    return this.view(updated);
  }

  /** Xếp lại thứ tự: gửi đủ mã mọi khối theo thứ tự mới */
  async reorder(admin: AuthUser, ids: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const rows = await this.customizedRows(tx);
      const current = rows.map((r) => r.id);
      if (ids.length !== current.length || !current.every((id) => ids.includes(id))) {
        throw new AppError(
          409,
          'SECTIONS_CHANGED',
          'Danh sách khối vừa có người khác sửa, bạn tải lại rồi xếp lại.',
        );
      }
      if (ids.every((id, i) => id === current[i])) return;
      for (const [i, id] of ids.entries()) {
        await tx.pageSection.update({ where: { id }, data: { sort: (i + 1) * 10 } });
      }
      const typeOf = new Map(rows.map((r) => [r.id, r.title ?? r.type]));
      await this.audit(tx, admin, 'REORDER_SECTIONS', null, {
        before: { order: current.map((id) => typeOf.get(id)!) },
        after: { order: ids.map((id) => typeOf.get(id)!) },
      });
    });
  }

  async remove(admin: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const rows = await this.customizedRows(tx);
      const row = rows.find((r) => r.id === id);
      if (!row) throw notFound();
      if (rows.length === 1) {
        throw new AppError(
          409,
          'LAST_SECTION',
          'Trang chủ cần ít nhất một khối. Muốn bỏ hết tùy chỉnh thì dùng Về mặc định.',
        );
      }
      await tx.pageSection.delete({ where: { id } });
      await this.audit(tx, admin, 'DELETE_SECTION', id, { before: this.auditFields(row) });
    });
  }

  // ----- phần chung -----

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

  private check(type: SectionType, raw: unknown): SectionConfig {
    const config = parseSectionConfig(type, raw);
    for (const url of sectionImages(config)) assertUploadedImage(this.storage, url);
    return config;
  }

  private rows(): Promise<PageSection[]> {
    return this.prisma.pageSection.findMany({ where: { shopId: null }, orderBy: ORDER });
  }

  private async customizedRows(tx: Tx): Promise<PageSection[]> {
    const rows = await tx.pageSection.findMany({ where: { shopId: null }, orderBy: ORDER });
    if (rows.length === 0) {
      throw new AppError(409, 'NOT_CUSTOMIZED', 'Bấm Bắt đầu tùy chỉnh trước khi sửa trang chủ.');
    }
    return rows;
  }

  /** Hai admin sửa cùng lúc thì làm lần lượt */
  private async lock(tx: Tx): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('page-sections:home'))`;
  }

  private audit(
    tx: Tx,
    admin: AuthUser,
    action: string,
    id: string | null,
    data: { before?: Record<string, unknown>; after?: Record<string, unknown> },
  ): Promise<void> {
    return writeAudit(tx, {
      actor: admin,
      action,
      targetType: 'PAGE_SECTION',
      targetId: id ?? 'home',
      ...data,
    });
  }

  private auditFields(r: PageSection) {
    return { type: r.type, title: r.title, config: r.config, hidden: r.hidden };
  }

  private view(r: PageSection): SectionView {
    return {
      id: r.id,
      type: r.type,
      title: r.title,
      config: (r.config ?? {}) as SectionConfig,
      hidden: r.hidden,
    };
  }
}
