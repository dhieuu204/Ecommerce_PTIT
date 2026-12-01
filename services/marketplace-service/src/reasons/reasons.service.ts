import { Injectable } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import {
  REASON_GROUPS,
  REASON_GROUP_KEYS,
  type ReasonGroup,
  type ReasonGroupInfo,
  type ReasonItem,
  type ReasonLists,
} from '@san/shared';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma';
import type { ReasonItemDto } from './dto/reasons.dto';

type Db = PrismaService | Prisma.TransactionClient;
type Saved = Partial<Record<ReasonGroup, ReasonItem[]>>;

/** Khóa trong site_contents */
const KEY = 'reasons';

const invalid = (fields: Record<string, string>) =>
  new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', { fields });

/** Danh sách lý do cho trang quản trị */
export interface AdminReasons {
  /** Các nhóm theo thứ tự hiện; `fields`: nhóm có dòng giải thích (hint) hay loại lỗi (kind) */
  groups: Array<Omit<ReasonGroupInfo, 'defaults'> & { key: ReasonGroup }>;
  lists: ReasonLists;
  /** Nhóm admin đã sửa khác mặc định */
  customized: ReasonGroup[];
}

/**
 * Danh sách lý do hủy đơn, trả hàng, báo cáo, từ chối (ADM-07). Nhóm admin đã sửa lưu ở site_contents, nhóm
 * chưa sửa dùng mặc định trong code (`packages/shared/src/reasons.ts`).
 */
@Injectable()
export class ReasonsService {
  constructor(private readonly prisma: PrismaService) {}

  async lists(): Promise<ReasonLists> {
    return merge(await this.saved(this.prisma));
  }

  async admin(): Promise<AdminReasons> {
    const saved = await this.saved(this.prisma);
    return {
      groups: REASON_GROUP_KEYS.map((key) => {
        const { label, usedBy, fields } = REASON_GROUPS[key];
        return { key, label, usedBy, fields };
      }),
      lists: merge(saved),
      customized: REASON_GROUP_KEYS.filter((g) => saved[g] !== undefined),
    };
  }

  /** Lý do đang có trong nhóm; không có thì null */
  async find(group: ReasonGroup, code: string): Promise<ReasonItem | null> {
    const lists = await this.lists();
    return lists[group].find((r) => r.code === code) ?? null;
  }

  async set(admin: AuthUser, group: ReasonGroup, items: ReasonItemDto[]): Promise<AdminReasons> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.locked(tx);
      const next = normalize(group, items, merge(before)[group]);
      await this.save(tx, { ...before, [group]: next });
      await writeAudit(tx, {
        actor: admin,
        action: 'UPDATE_REASONS',
        targetType: 'REASONS',
        targetId: group,
        before: { items: merge(before)[group].map((r) => r.label) },
        after: { items: next.map((r) => r.label) },
      });
    });
    return this.admin();
  }

  /** Về danh sách mặc định */
  async reset(admin: AuthUser, group: ReasonGroup): Promise<AdminReasons> {
    await this.prisma.$transaction(async (tx) => {
      const { [group]: old, ...rest } = await this.locked(tx);
      if (!old) return;
      await this.save(tx, rest);
      await writeAudit(tx, {
        actor: admin,
        action: 'RESET_REASONS',
        targetType: 'REASONS',
        targetId: group,
        before: { items: old.map((r) => r.label) },
        after: { items: REASON_GROUPS[group].defaults.map((r) => r.label) },
      });
    });
    return this.admin();
  }

  /** Hai admin sửa hai nhóm cùng lúc: sửa lần lượt, không ghi đè nhau */
  private async locked(tx: Prisma.TransactionClient): Promise<Saved> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('site-reasons'))`;
    return this.saved(tx);
  }

  private async saved(db: Db): Promise<Saved> {
    const row = await db.siteContent.findUnique({ where: { key: KEY } });
    return (row?.value ?? {}) as unknown as Saved;
  }

  private async save(tx: Prisma.TransactionClient, value: Saved): Promise<void> {
    const data = value as unknown as Prisma.InputJsonObject;
    await tx.siteContent.upsert({
      where: { key: KEY },
      create: { key: KEY, value: data },
      update: { value: data },
    });
  }
}

function merge(saved: Saved): ReasonLists {
  return Object.fromEntries(
    REASON_GROUP_KEYS.map((g) => [g, saved[g] ?? REASON_GROUPS[g].defaults]),
  ) as ReasonLists;
}

/** Giữ mã của lý do có sẵn, sinh mã cho lý do mới; kiểm trùng chữ và trường riêng của nhóm */
function normalize(
  group: ReasonGroup,
  items: ReasonItemDto[],
  current: ReasonItem[],
): ReasonItem[] {
  const info = REASON_GROUPS[group];
  const known = new Set([...current, ...info.defaults].map((r) => r.code));
  const codes = new Set<string>();
  const labels = new Set<string>();
  const errors: Record<string, string> = {};
  const out = items.map((d, i): ReasonItem => {
    const label = d.label.toLocaleLowerCase('vi');
    if (labels.has(label)) errors[`items.${i}.label`] = 'Lý do này bị trùng.';
    // Hộp chọn lý do luôn có sẵn lựa chọn "Khác" để tự ghi
    if (label === 'khác') errors[`items.${i}.label`] = 'Lựa chọn "Khác" đã có sẵn.';
    labels.add(label);
    if (info.fields.includes('kind') && !d.kind) {
      errors[`items.${i}.kind`] = 'Chọn lỗi của hàng hoặc lỗi của shop.';
    }
    const code =
      d.code && known.has(d.code) && !codes.has(d.code)
        ? d.code
        : `R${randomBytes(6).toString('hex').toUpperCase()}`;
    codes.add(code);
    return {
      code,
      label: d.label,
      ...(info.fields.includes('hint') && d.hint ? { hint: d.hint } : {}),
      ...(info.fields.includes('kind') && d.kind ? { kind: d.kind } : {}),
    };
  });
  if (Object.keys(errors).length) throw invalid(errors);
  return out;
}
