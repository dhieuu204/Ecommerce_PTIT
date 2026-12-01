import { Injectable } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import type { Prisma } from '../../generated/prisma';
import { assertUploadedImage } from '../common/content-rules';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import {
  contrastWithWhite,
  MIN_CONTRAST,
  SITE_DEFAULTS,
  SITE_KEYS,
  type SiteContents,
  type SiteDto,
  type SiteKey,
} from './site-defaults';

/** Thông tin sàn do admin đặt (ADM-06): tên và logo, liên hệ, chân trang, màu chủ đạo */
@Injectable()
export class SiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Mục nào admin chưa đặt thì dùng mặc định */
  async get(): Promise<SiteContents> {
    const rows = await this.prisma.siteContent.findMany({ where: { key: { in: SITE_KEYS } } });
    const saved = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<SiteContents>;
    return { ...SITE_DEFAULTS, ...saved };
  }

  /** Các mục admin đã đặt khác mặc định */
  async customizedKeys(): Promise<SiteKey[]> {
    const rows = await this.prisma.siteContent.findMany({ where: { key: { in: SITE_KEYS } } });
    return rows.map((r) => r.key as SiteKey);
  }

  async set(admin: AuthUser, key: SiteKey, dto: SiteDto): Promise<SiteContents> {
    const value = this.normalize(key, dto);
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.siteContent.findUnique({ where: { key } });
      const old = before?.value ?? SITE_DEFAULTS[key];
      const data = value as unknown as Prisma.InputJsonObject;
      await tx.siteContent.upsert({
        where: { key },
        create: { key, value: data },
        update: { value: data },
      });
      await writeAudit(tx, {
        actor: admin,
        action: 'UPDATE_SITE',
        targetType: 'SITE',
        targetId: key,
        before: old as object,
        after: value,
      });
    });
    return this.get();
  }

  /** Bỏ phần đã đặt, về mặc định */
  async reset(admin: AuthUser, key: SiteKey): Promise<SiteContents> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.siteContent.findUnique({ where: { key } });
      if (!before) return;
      await tx.siteContent.delete({ where: { key } });
      await writeAudit(tx, {
        actor: admin,
        action: 'RESET_SITE',
        targetType: 'SITE',
        targetId: key,
        before: before.value as object,
        after: SITE_DEFAULTS[key],
      });
    });
    return this.get();
  }

  /** Điền đủ trường (mục không gửi thành null), kiểm ảnh và độ tương phản màu */
  private normalize(key: SiteKey, dto: SiteDto): SiteContents[SiteKey] {
    const plain = JSON.parse(JSON.stringify(dto)) as Record<string, unknown>;
    if (key === 'brand') {
      const brand = { ...SITE_DEFAULTS.brand, ...plain } as SiteContents['brand'];
      if (brand.logoUrl) assertUploadedImage(this.storage, brand.logoUrl);
      return brand;
    }
    if (key === 'theme') {
      const theme = plain as SiteContents['theme'];
      if (contrastWithWhite(theme.primary) < MIN_CONTRAST) {
        const message = 'Màu quá nhạt, chữ trắng trên nút sẽ khó đọc. Bạn chọn màu đậm hơn.';
        throw new AppError(400, 'VALIDATION_ERROR', message, { fields: { primary: message } });
      }
      return theme;
    }
    return { ...SITE_DEFAULTS[key], ...plain } as SiteContents[SiteKey];
  }
}
