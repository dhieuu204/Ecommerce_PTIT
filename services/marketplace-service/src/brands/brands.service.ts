import { Injectable } from '@nestjs/common';
import { AppError, EventBus, skipTake, toPage, writeAudit, type AuthUser } from '@san/nest-common';
import { ADMIN_ALERT_CREATED, type Page } from '@san/shared';
import { Prisma, type Brand } from '../../generated/prisma';
import { foldText, words } from '../catalog/search/parse-query';
import { assertUploadedImage } from '../common/content-rules';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import { StorageService } from '../uploads/storage.service';
import { CATALOG_IMAGE_PREFIX } from '../uploads/uploads.controller';
import type { BrandEntry } from './default-brands';
import type {
  AdminBrandQuery,
  CreateBrandDto,
  DecideBrandDto,
  ProposeBrandDto,
  UpdateBrandDto,
} from './dto/brand.dto';

/** Thương hiệu hiện công khai */
export interface BrandRef {
  name: string;
  slug: string;
  logoUrl: string | null;
}

/** Thương hiệu seller chọn khi đăng hàng */
export interface SellerBrand extends BrandRef {
  id: string;
  /** PENDING: đề xuất của chính shop đang chờ duyệt */
  status: Brand['status'];
  /** Cụm từ không dấu để gợi ý hãng theo tên sản phẩm */
  keywords: string[];
}

export interface AdminBrand extends SellerBrand {
  sort: number;
  productCount: number;
  proposedBy: { shopId: string; shopName: string } | null;
  rejectReason: string | null;
  createdAt: Date;
}

/** Danh sách hãng dùng cho tìm kiếm giữ trong bộ nhớ bao lâu (bản service khác sửa thì chậm nhất chừng này) */
const ENTRIES_TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 30_000;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy thương hiệu.');
const brandExists = () =>
  new AppError(409, 'BRAND_EXISTS', 'Thương hiệu này đã có, bạn chọn trong danh sách.');

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** "Bang & Olufsen" → "bang-olufsen": vừa là mã trên đường dẫn vừa để không trùng tên */
export const brandSlug = (name: string) => words(foldText(name)).join('-').slice(0, 60);

/** Từ khóa không dấu, chữ thường; luôn có tên hãng. Cụm nhiều từ ("bang olufsen") khớp khi có đủ các từ */
function cleanKeywords(name: string, keywords: string[]): string[] {
  const phrases = [name, ...keywords].map((k) => words(foldText(k)).join(' ')).filter(Boolean);
  return [...new Set(phrases)].slice(0, 20);
}

/** Thương hiệu (CAT-05): admin quản lý, seller chọn hoặc đề xuất */
@Injectable()
export class BrandsService {
  private cache: { at: number; entries: BrandEntry[] } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly events: EventBus,
  ) {}

  /** Hãng đang dùng và từ khóa, theo thứ tự ưu tiên, cho bộ tìm kiếm */
  async entries(): Promise<BrandEntry[]> {
    if (this.cache && Date.now() - this.cache.at < ENTRIES_TTL_MS) return this.cache.entries;
    const rows = await this.prisma.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    });
    const entries = rows.map((b) => ({ key: b.slug, label: b.name, words: b.keywords }));
    this.cache = { at: Date.now(), entries };
    return entries;
  }

  /** Hãng đang dùng (công khai) */
  async publicList(): Promise<BrandRef[]> {
    const rows = await this.prisma.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
    });
    return rows.map((b) => ({ name: b.name, slug: b.slug, logoUrl: b.logoUrl }));
  }

  // ----- người bán -----

  /** Hãng đang dùng và các đề xuất của shop còn chờ duyệt */
  async sellerList(user: AuthUser): Promise<SellerBrand[]> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const rows = await this.prisma.brand.findMany({
      where: { OR: [{ status: 'ACTIVE' }, { status: 'PENDING', proposedByShopId: shop.id }] },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    });
    return rows.map((b) => this.sellerView(b));
  }

  /** Đề xuất hãng mới: dùng được ngay cho hàng của shop, hiện ra sàn khi được duyệt */
  async propose(user: AuthUser, dto: ProposeBrandDto): Promise<SellerBrand> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const slug = brandSlug(dto.name);
    if (!slug) throw this.invalidName();
    const existing = await this.prisma.brand.findUnique({ where: { slug } });
    if (existing) {
      // Đề xuất lại đúng hãng mình đang chờ duyệt: trả lại hãng đó
      if (existing.status === 'PENDING' && existing.proposedByShopId === shop.id) {
        return this.sellerView(existing);
      }
      if (existing.status === 'HIDDEN') {
        throw new AppError(
          409,
          'BRAND_HIDDEN',
          'Thương hiệu này đã bị từ chối hoặc ngừng dùng trên sàn.',
        );
      }
      if (existing.status === 'PENDING') {
        throw new AppError(
          409,
          'BRAND_PENDING',
          'Thương hiệu này đã có shop khác đề xuất và đang chờ duyệt.',
        );
      }
      throw brandExists();
    }
    try {
      const brand = await this.prisma.$transaction(async (tx) => {
        const created = await tx.brand.create({
          data: {
            name: dto.name,
            slug,
            keywords: cleanKeywords(dto.name, []),
            status: 'PENDING',
            proposedByShopId: shop.id,
          },
        });
        // Báo admin kiểm duyệt (tài liệu 26)
        await this.events.publish(tx, ADMIN_ALERT_CREATED, {
          ref: created.id,
          permissions: ['MODERATION'],
          title: `Shop đề xuất thương hiệu "${created.name}"`,
          content: `Shop ${shop.name ?? ''} đề xuất thêm thương hiệu "${created.name}". Xem rồi duyệt hoặc từ chối.`,
          link: '/quan-tri/thuong-hieu',
        });
        return created;
      });
      return this.sellerView(brand);
    } catch (e) {
      throw isUniqueViolation(e) ? brandExists() : e;
    }
  }

  // ----- admin -----

  async adminList(q: AdminBrandQuery): Promise<Page<AdminBrand>> {
    const where: Prisma.BrandWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.brand.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        include: ADMIN_INCLUDE,
        ...skipTake(q),
      }),
      this.prisma.brand.count({ where }),
    ]);
    return toPage(
      rows.map((b) => this.adminView(b)),
      total,
      q,
    );
  }

  async create(admin: AuthUser, dto: CreateBrandDto): Promise<AdminBrand> {
    const slug = brandSlug(dto.name);
    if (!slug) throw this.invalidName();
    this.checkLogo(dto.logoUrl);
    try {
      const brand = await this.prisma.$transaction(async (tx) => {
        const created = await tx.brand.create({
          data: {
            name: dto.name,
            slug,
            keywords: cleanKeywords(dto.name, dto.keywords ?? []),
            logoUrl: dto.logoUrl ?? null,
            sort: dto.sort ?? 100,
          },
          include: ADMIN_INCLUDE,
        });
        await this.audit(tx, admin, 'CREATE_BRAND', created.id, {
          after: this.auditFields(created),
        });
        return created;
      });
      this.cache = null;
      return this.adminView(brand);
    } catch (e) {
      throw isUniqueViolation(e) ? brandExists() : e;
    }
  }

  /** Sửa hãng. Mã (slug) theo tên, đổi tên là đường dẫn lọc cũ không dùng được nữa */
  async update(admin: AuthUser, id: string, dto: UpdateBrandDto): Promise<AdminBrand> {
    try {
      const brand = await this.prisma.$transaction(async (tx) => {
        const before = await tx.brand.findUnique({ where: { id }, include: ADMIN_INCLUDE });
        if (!before) throw notFound();
        if (dto.status && before.status === 'PENDING') {
          throw new AppError(409, 'BRAND_PENDING', 'Hãy duyệt hoặc từ chối đề xuất này.');
        }
        if (dto.logoUrl !== undefined && dto.logoUrl !== before.logoUrl) {
          this.checkLogo(dto.logoUrl);
        }
        const name = dto.name ?? before.name;
        const slug = dto.name === undefined ? before.slug : brandSlug(name);
        if (!slug) throw this.invalidName();
        const after = await tx.brand.update({
          where: { id },
          data: {
            name,
            slug,
            keywords:
              dto.name === undefined && dto.keywords === undefined
                ? undefined
                : cleanKeywords(name, dto.keywords ?? before.keywords),
            logoUrl: dto.logoUrl,
            sort: dto.sort ?? undefined,
            status: dto.status ?? undefined,
            // Bật lại hãng từng bị từ chối thì bỏ lý do cũ
            ...(dto.status === 'ACTIVE' ? { rejectReason: null } : {}),
          },
          include: ADMIN_INCLUDE,
        });
        const [a, b] = [this.auditFields(before), this.auditFields(after)];
        if (JSON.stringify(a) !== JSON.stringify(b)) {
          await this.audit(tx, admin, 'UPDATE_BRAND', id, { before: a, after: b });
        }
        return after;
      });
      this.cache = null;
      return this.adminView(brand);
    } catch (e) {
      throw isUniqueViolation(e) ? brandExists() : e;
    }
  }

  /** Duyệt / từ chối đề xuất; từ chối thì gỡ hãng khỏi hàng đang gắn. Báo cho shop đề xuất */
  async decide(admin: AuthUser, id: string, dto: DecideBrandDto): Promise<AdminBrand> {
    const reject = dto.decision === 'REJECT';
    if (reject && !dto.reason) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { reason: 'Vui lòng nhập lý do từ chối.' },
      });
    }
    const brand = await this.prisma.$transaction(async (tx) => {
      // Câu UPDATE có điều kiện: hai admin cùng quyết định thì chỉ một người được
      const { count } = await tx.brand.updateMany({
        where: { id, status: 'PENDING' },
        data: reject ? { status: 'HIDDEN', rejectReason: dto.reason } : { status: 'ACTIVE' },
      });
      if (count === 0) {
        if (!(await tx.brand.findUnique({ where: { id } }))) throw notFound();
        throw new AppError(409, 'BRAND_DECIDED', 'Đề xuất này đã được xử lý, bạn tải lại.');
      }
      if (reject) {
        await tx.product.updateMany({ where: { brandId: id }, data: { brandId: null } });
      }
      const after = await tx.brand.findUniqueOrThrow({
        where: { id },
        include: { ...ADMIN_INCLUDE, proposedByShop: { select: { name: true, ownerId: true } } },
      });
      await this.audit(tx, admin, reject ? 'REJECT_BRAND' : 'APPROVE_BRAND', id, {
        reason: dto.reason,
        after: this.auditFields(after),
      });
      if (after.proposedByShop) {
        await this.notifications.notify(tx, {
          userId: after.proposedByShop.ownerId,
          type: reject ? 'BRAND_REJECTED' : 'BRAND_APPROVED',
          title: reject ? 'Thương hiệu bạn đề xuất bị từ chối' : 'Thương hiệu đã được duyệt',
          content: reject
            ? `Thương hiệu ${after.name} bị từ chối: ${dto.reason}. Hàng đang gắn hãng này chuyển về không có thương hiệu.`
            : `Thương hiệu ${after.name} đã hiện trên sàn cùng các sản phẩm bạn gắn.`,
          link: '/kenh-nguoi-ban/san-pham',
        });
      }
      return after;
    });
    this.cache = null;
    return this.adminView(brand);
  }

  /** Xóa hãng chưa có sản phẩm nào gắn; đã có thì ẩn */
  async remove(admin: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const brand = await tx.brand.findUnique({ where: { id }, include: ADMIN_INCLUDE });
      if (!brand) throw notFound();
      if (brand._count.products > 0) {
        throw new AppError(
          409,
          'BRAND_IN_USE',
          'Thương hiệu đang có sản phẩm nên không xóa được. Bạn có thể ẩn thay vì xóa.',
        );
      }
      await tx.brand.delete({ where: { id } });
      await this.audit(tx, admin, 'DELETE_BRAND', id, { before: this.auditFields(brand) });
    });
    this.cache = null;
  }

  // ----- phần chung -----

  private checkLogo(url: string | null | undefined): void {
    if (url) assertUploadedImage(this.storage, url, CATALOG_IMAGE_PREFIX);
  }

  private invalidName(): AppError {
    return new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
      fields: { name: 'Tên thương hiệu phải có chữ hoặc số.' },
    });
  }

  private audit(
    tx: Prisma.TransactionClient,
    admin: AuthUser,
    action: string,
    id: string,
    data: { reason?: string | null; before?: object; after?: object },
  ): Promise<void> {
    return writeAudit(tx, { actor: admin, action, targetType: 'BRAND', targetId: id, ...data });
  }

  private auditFields(b: Brand) {
    return {
      name: b.name,
      keywords: b.keywords,
      logoUrl: b.logoUrl,
      sort: b.sort,
      status: b.status,
    };
  }

  private sellerView(b: Brand): SellerBrand {
    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      logoUrl: b.logoUrl,
      status: b.status,
      keywords: b.keywords,
    };
  }

  private adminView(b: AdminRow): AdminBrand {
    return {
      ...this.sellerView(b),
      sort: b.sort,
      productCount: b._count.products,
      proposedBy: b.proposedByShopId
        ? { shopId: b.proposedByShopId, shopName: b.proposedByShop?.name ?? '' }
        : null,
      rejectReason: b.rejectReason,
      createdAt: b.createdAt,
    };
  }
}

const ADMIN_INCLUDE = {
  _count: { select: { products: true } },
  proposedByShop: { select: { name: true } },
} satisfies Prisma.BrandInclude;

type AdminRow = Prisma.BrandGetPayload<{ include: typeof ADMIN_INCLUDE }>;
