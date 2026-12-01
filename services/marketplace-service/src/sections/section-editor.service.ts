import { Injectable } from '@nestjs/common';
import { AppError } from '@san/nest-common';
import type { PageSection, Prisma, SectionType } from '../../generated/prisma';
import { PrismaService } from '../prisma.service';
import type { CreateSectionDto, UpdateSectionDto } from './dto/section.dto';
import { SINGLE_TYPES, type SectionConfig } from './section-config';

/** Một khối ở trang quản lý */
export interface SectionView {
  /** Trống: khối của bố cục mặc định, chưa lưu */
  id: string | null;
  type: SectionType;
  title: string | null;
  config: SectionConfig;
  hidden: boolean;
}

type Tx = Prisma.TransactionClient;

/** Một trang dạng khối: trang chủ sàn (admin dựng) hoặc trang một shop (seller dựng) */
export interface SectionScope {
  /** null = trang chủ */
  shopId: string | null;
  /** Tên trang trong câu báo lỗi, ví dụ "Trang chủ" */
  label: string;
  /** Kiểm cấu hình của một khối, sai thì ném lỗi */
  check(type: SectionType, raw: unknown): SectionConfig | Promise<SectionConfig>;
  /** Bố cục khi chưa tùy chỉnh */
  defaults(): Promise<SectionView[]>;
  /** Ghi nhật ký (chỉ trang chủ do admin sửa) */
  audit?(
    tx: Tx,
    action: string,
    id: string | null,
    data: { before?: Record<string, unknown>; after?: Record<string, unknown> },
  ): Promise<void>;
}

/** Một trang tối đa bao nhiêu khối */
const MAX_SECTIONS = 30;

const ORDER: Prisma.PageSectionOrderByWithRelationInput[] = [
  { sort: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy khối.');

/**
 * Thêm, sửa, xếp, xóa khối của một trang (ADM-04, SHP-08). Chưa tùy chỉnh thì trang dùng bố cục mặc định; bấm
 * "Bắt đầu tùy chỉnh" thì chép bố cục mặc định thành dữ liệu rồi sửa tùy ý.
 */
@Injectable()
export class SectionEditor {
  constructor(private readonly prisma: PrismaService) {}

  /** Các khối đang dùng: đã lưu, hoặc bố cục mặc định */
  async current(scope: SectionScope): Promise<{ customized: boolean; sections: SectionView[] }> {
    const rows = await this.rows(this.prisma, scope);
    return rows.length > 0
      ? { customized: true, sections: rows.map(sectionView) }
      : { customized: false, sections: await scope.defaults() };
  }

  /** Chép bố cục mặc định thành dữ liệu để bắt đầu sửa */
  async customize(scope: SectionScope): Promise<void> {
    const defaults = await scope.defaults();
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope);
      if (await tx.pageSection.count({ where: { shopId: scope.shopId } })) {
        throw new AppError(
          409,
          'ALREADY_CUSTOMIZED',
          `${scope.label} đã được tùy chỉnh, bạn tải lại.`,
        );
      }
      await tx.pageSection.createMany({
        data: defaults.map((s, i) => ({
          shopId: scope.shopId,
          type: s.type,
          title: s.title,
          config: s.config as Prisma.InputJsonObject,
          sort: (i + 1) * 10,
        })),
      });
      await scope.audit?.(tx, 'CUSTOMIZE_HOME', null, { after: { sections: defaults.length } });
    });
  }

  /** Bỏ mọi tùy chỉnh, quay về bố cục mặc định. Nhật ký giữ lại bố cục vừa bỏ */
  async reset(scope: SectionScope): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope);
      const rows = await this.rows(tx, scope);
      if (rows.length === 0) return;
      await tx.pageSection.deleteMany({ where: { shopId: scope.shopId } });
      await scope.audit?.(tx, 'RESET_HOME', null, {
        before: { sections: rows.map(auditFields) },
      });
    });
  }

  async create(scope: SectionScope, dto: CreateSectionDto): Promise<SectionView> {
    const config = await scope.check(dto.type, dto.config);
    const created = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope);
      const rows = await this.customizedRows(tx, scope);
      if (rows.length >= MAX_SECTIONS) {
        throw new AppError(
          409,
          'TOO_MANY_SECTIONS',
          `${scope.label} có tối đa ${MAX_SECTIONS} khối, hãy bỏ bớt khối không dùng.`,
        );
      }
      if (SINGLE_TYPES.includes(dto.type) && rows.some((r) => r.type === dto.type)) {
        throw new AppError(
          409,
          'SECTION_EXISTS',
          `${scope.label} đã có khối này, hãy sửa khối đang có.`,
        );
      }
      const row = await tx.pageSection.create({
        data: {
          shopId: scope.shopId,
          type: dto.type,
          title: dto.title ?? null,
          config: config as Prisma.InputJsonObject,
          hidden: dto.hidden ?? false,
          sort: Math.max(0, ...rows.map((r) => r.sort)) + 10,
        },
      });
      await scope.audit?.(tx, 'CREATE_SECTION', row.id, { after: auditFields(row) });
      return row;
    });
    return sectionView(created);
  }

  async update(scope: SectionScope, id: string, dto: UpdateSectionDto): Promise<SectionView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.pageSection.findFirst({ where: { id, shopId: scope.shopId } });
      if (!before) throw notFound();
      const config =
        dto.config === undefined ? undefined : await scope.check(before.type, dto.config);
      const after = await tx.pageSection.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.hidden != null ? { hidden: dto.hidden } : {}),
          ...(config ? { config: config as Prisma.InputJsonObject } : {}),
        },
      });
      const [a, b] = [auditFields(before), auditFields(after)];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        await scope.audit?.(tx, 'UPDATE_SECTION', id, { before: a, after: b });
      }
      return after;
    });
    return sectionView(updated);
  }

  /** Xếp lại thứ tự: gửi đủ mã mọi khối theo thứ tự mới */
  async reorder(scope: SectionScope, ids: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope);
      const rows = await this.customizedRows(tx, scope);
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
      const nameOf = new Map(rows.map((r) => [r.id, r.title ?? r.type]));
      await scope.audit?.(tx, 'REORDER_SECTIONS', null, {
        before: { order: current.map((id) => nameOf.get(id)!) },
        after: { order: ids.map((id) => nameOf.get(id)!) },
      });
    });
  }

  async remove(scope: SectionScope, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope);
      const rows = await this.customizedRows(tx, scope);
      const row = rows.find((r) => r.id === id);
      if (!row) throw notFound();
      if (rows.length === 1) {
        throw new AppError(
          409,
          'LAST_SECTION',
          `${scope.label} cần ít nhất một khối. Muốn bỏ hết tùy chỉnh thì dùng Về mặc định.`,
        );
      }
      await tx.pageSection.delete({ where: { id } });
      await scope.audit?.(tx, 'DELETE_SECTION', id, { before: auditFields(row) });
    });
  }

  // ----- phần chung -----

  private rows(db: Tx | PrismaService, scope: SectionScope): Promise<PageSection[]> {
    return db.pageSection.findMany({ where: { shopId: scope.shopId }, orderBy: ORDER });
  }

  private async customizedRows(tx: Tx, scope: SectionScope): Promise<PageSection[]> {
    const rows = await this.rows(tx, scope);
    if (rows.length === 0) {
      throw new AppError(
        409,
        'NOT_CUSTOMIZED',
        `Bấm Bắt đầu tùy chỉnh trước khi sửa ${scope.label.toLowerCase()}.`,
      );
    }
    return rows;
  }

  /** Hai người sửa cùng một trang cùng lúc thì làm lần lượt */
  private async lock(tx: Tx, scope: SectionScope): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`page-sections:${scope.shopId ?? 'home'}`}))`;
  }
}

function auditFields(r: PageSection) {
  return { type: r.type, title: r.title, config: r.config, hidden: r.hidden };
}

export function sectionView(r: PageSection): SectionView {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    config: (r.config ?? {}) as SectionConfig,
    hidden: r.hidden,
  };
}
