import { Injectable } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import type { Banner, BannerSlot, Prisma } from '../../generated/prisma';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import { BANNER_IMAGE_PREFIX } from '../uploads/uploads.controller';
import type { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto';

/** Banner trên trang chủ */
export interface BannerView {
  id: string;
  slot: BannerSlot;
  imageUrl: string;
  alt: string;
  link: string;
}

/** Banner ở trang admin */
export interface AdminBannerView extends BannerView {
  sort: number;
  hidden: boolean;
  createdAt: Date;
}

/** Mỗi chỗ trang chủ hiện tối đa bao nhiêu banner (theo bố cục); thừa thì lấy các banner đứng trước */
const SLOT_LIMIT: Record<BannerSlot, number> = { HERO: 8, SIDE: 2, LAPTOP: 1 };

const ORDER: Prisma.BannerOrderByWithRelationInput[] = [
  { sort: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy banner.');

/** Banner trang chủ (ADM-03) */
@Injectable()
export class BannersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Banner đang hiện trên trang chủ, đúng số chỗ mỗi vị trí */
  async list(): Promise<BannerView[]> {
    const rows = await this.prisma.banner.findMany({ where: { hidden: false }, orderBy: ORDER });
    const used: Record<BannerSlot, number> = { HERO: 0, SIDE: 0, LAPTOP: 0 };
    return rows.filter((b) => ++used[b.slot] <= SLOT_LIMIT[b.slot]).map((b) => this.view(b));
  }

  async adminList(): Promise<AdminBannerView[]> {
    const rows = await this.prisma.banner.findMany({ orderBy: [{ slot: 'asc' }, ...ORDER] });
    return rows.map((b) => this.adminView(b));
  }

  async create(admin: AuthUser, dto: CreateBannerDto): Promise<AdminBannerView> {
    this.checkImage(dto.imageUrl);
    const created = await this.prisma.$transaction(async (tx) => {
      const banner = await tx.banner.create({
        data: {
          slot: dto.slot,
          imageUrl: dto.imageUrl,
          alt: dto.alt,
          link: dto.link,
          sort: dto.sort ?? 0,
          hidden: dto.hidden ?? false,
        },
      });
      await writeAudit(tx, {
        actor: admin,
        action: 'CREATE_BANNER',
        targetType: 'BANNER',
        targetId: banner.id,
        after: this.auditFields(banner),
      });
      return banner;
    });
    return this.adminView(created);
  }

  async update(admin: AuthUser, id: string, dto: UpdateBannerDto): Promise<AdminBannerView> {
    if (dto.imageUrl != null) this.checkImage(dto.imageUrl);
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.banner.findUnique({ where: { id } });
      if (!before) throw notFound();
      const after = await tx.banner.update({
        where: { id },
        // null hoặc không gửi: giữ giá trị cũ
        data: {
          slot: dto.slot ?? undefined,
          imageUrl: dto.imageUrl ?? undefined,
          alt: dto.alt ?? undefined,
          link: dto.link ?? undefined,
          sort: dto.sort ?? undefined,
          hidden: dto.hidden ?? undefined,
        },
      });
      const changed = (Object.keys(this.auditFields(before)) as Array<keyof Banner>).filter(
        (k) => before[k] !== after[k],
      );
      if (changed.length > 0) {
        await writeAudit(tx, {
          actor: admin,
          action: 'UPDATE_BANNER',
          targetType: 'BANNER',
          targetId: id,
          before: Object.fromEntries(changed.map((k) => [k, before[k]])),
          after: Object.fromEntries(changed.map((k) => [k, after[k]])),
        });
      }
      return after;
    });
    return this.adminView(updated);
  }

  async remove(admin: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const banner = await tx.banner.findUnique({ where: { id } });
      if (!banner) throw notFound();
      await tx.banner.delete({ where: { id } });
      await writeAudit(tx, {
        actor: admin,
        action: 'DELETE_BANNER',
        targetType: 'BANNER',
        targetId: id,
        before: this.auditFields(banner),
      });
    });
  }

  /** Chỉ nhận ảnh đã tải qua POST /uploads/banner-image, không nhận ảnh trang khác */
  private checkImage(url: string): void {
    const prefix = this.storage.publicUrl(BANNER_IMAGE_PREFIX);
    if (!url.startsWith(prefix) || !/^[\w-]+\.\w+$/.test(url.slice(prefix.length))) {
      throw new AppError(400, 'INVALID_BANNER_IMAGE', 'Ảnh banner phải được tải lên từ trang này.');
    }
  }

  private auditFields(b: Banner) {
    return {
      slot: b.slot,
      imageUrl: b.imageUrl,
      alt: b.alt,
      link: b.link,
      sort: b.sort,
      hidden: b.hidden,
    };
  }

  private view(b: Banner): BannerView {
    return { id: b.id, slot: b.slot, imageUrl: b.imageUrl, alt: b.alt, link: b.link };
  }

  private adminView(b: Banner): AdminBannerView {
    return { ...this.view(b), sort: b.sort, hidden: b.hidden, createdAt: b.createdAt };
  }
}
