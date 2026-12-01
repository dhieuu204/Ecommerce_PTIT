import { Injectable } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import { AppConfig } from '../config';
import { NotificationsService } from '../notifications/notifications.service';
import { vnTime } from '../notifications/notifier.service';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma';
import { parseHours, slotStarting, vnDate, vnDayStart, type HoursOf, type Slot } from './slots';

type Tx = Prisma.TransactionClient;
type Db = PrismaService | Tx;

/** Khung giờ áp dụng từ một ngày (giờ Việt Nam) */
export interface FlashSchedule {
  /** YYYY-MM-DD */
  from: string;
  hours: number[];
}

/** Khung giờ đang dùng và lần đổi sắp tới */
export interface FlashHoursView {
  /** Giờ bắt đầu các khung hôm nay */
  hours: number[];
  /** Lần đổi đang chờ tới ngày áp dụng; null = không có */
  next: FlashSchedule | null;
  /** Giờ mặc định trong cấu hình */
  defaults: number[];
  /** Ngày sớm nhất áp dụng được khung mới (ngày mai) */
  earliest: string;
  /** Shop đăng ký trước được bao nhiêu ngày */
  daysAhead: number;
}

/** Hàng shop đã đăng ký ở khung sắp bị bỏ */
export interface AffectedSlots {
  slots: Array<{ startAt: Date; products: number }>;
  products: number;
  shops: number;
}

const KEY = 'flash_sale_hours';
const DAY = 86_400_000;
/** Khóa của việc đổi khung giờ: shop đang đăng ký thì chờ, đăng ký sau khi đổi thì thấy khung mới */
const LOCK = 'flash-hours';

/** Giờ của từng ngày: lần đổi gần nhất đã tới ngày áp dụng, chưa có thì giờ mặc định */
export function hoursFrom(schedules: FlashSchedule[], defaults: number[]): HoursOf {
  return (dayStart) => {
    const day = vnDate(dayStart);
    let hours = defaults;
    for (const s of schedules) if (s.from <= day) hours = s.hours;
    return hours;
  };
}

/** Các lần đổi đã lưu, xếp theo ngày áp dụng */
async function loadSchedules(db: Db): Promise<FlashSchedule[]> {
  const row = await db.siteContent.findUnique({ where: { key: KEY } });
  const list = (row?.value as { schedules?: FlashSchedule[] } | undefined)?.schedules ?? [];
  return [...list].sort((a, b) => a.from.localeCompare(b.from));
}

/** Giờ của từng ngày đọc từ database (dùng cả ở script dữ liệu demo) */
export async function loadHours(db: Db, defaults: number[]): Promise<HoursOf> {
  return hoursFrom(await loadSchedules(db), defaults);
}

/**
 * Khung giờ Flash Sale do admin đặt (FLS-04), lưu ở site_contents. Đổi giờ áp từ một ngày (sớm nhất ngày mai);
 * hàng shop đã đăng ký ở khung bị bỏ thì admin phải xác nhận, hệ thống gỡ hàng đó và báo từng shop.
 */
@Injectable()
export class FlashHoursService {
  private readonly defaults: number[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
  ) {
    this.defaults = parseHours(config.flashSaleHours);
  }

  hours(db: Db = this.prisma): Promise<HoursOf> {
    return loadHours(db, this.defaults);
  }

  /** Giữ khung giờ không đổi trong giao dịch đăng ký của shop */
  async lockForRegister(tx: Tx): Promise<HoursOf> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${LOCK}))`;
    return this.hours(tx);
  }

  async view(now = new Date()): Promise<FlashHoursView> {
    const schedules = await loadSchedules(this.prisma);
    const today = vnDate(now.getTime());
    return {
      hours: hoursFrom(schedules, this.defaults)(vnDayStart(now.getTime())),
      next: schedules.find((s) => s.from > today) ?? null,
      defaults: this.defaults,
      earliest: vnDate(now.getTime() + DAY),
      daysAhead: this.config.flashSaleDaysAhead,
    };
  }

  /** Đặt khung giờ mới từ ngày `from` (thay lần đổi đang chờ nếu có) */
  async set(
    admin: AuthUser,
    dto: { from: string; hours: number[]; force?: boolean },
    now = new Date(),
  ): Promise<FlashHoursView> {
    const earliest = vnDate(now.getTime() + DAY);
    if (dto.from < earliest || dto.from > vnDate(now.getTime() + 60 * DAY)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { from: 'Ngày áp dụng từ ngày mai tới 60 ngày nữa.' },
      });
    }
    const hours = [...new Set(dto.hours)].sort((a, b) => a - b);
    await this.change(admin, { from: dto.from, hours }, dto.force ?? false, now);
    return this.view(now);
  }

  /** Bỏ lần đổi đang chờ */
  async cancelNext(admin: AuthUser, force: boolean, now = new Date()): Promise<FlashHoursView> {
    await this.change(admin, null, force, now);
    return this.view(now);
  }

  private async change(
    admin: AuthUser,
    next: FlashSchedule | null,
    force: boolean,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK}))`;
      const before = await loadSchedules(tx);
      const today = vnDate(now.getTime());
      const past = before.filter((s) => s.from <= today).slice(-1);
      const schedules = next ? [...past, next] : past;
      await this.fitItems(tx, hoursFrom(schedules, this.defaults), force, now);
      const value = { schedules } as unknown as Prisma.InputJsonObject;
      await tx.siteContent.upsert({
        where: { key: KEY },
        create: { key: KEY, value },
        update: { value },
      });
      await writeAudit(tx, {
        actor: admin,
        action: 'UPDATE_FLASH_HOURS',
        targetType: 'FLASH_SALE',
        targetId: 'hours',
        before: { schedules: before },
        after: { schedules },
      });
    });
  }

  /**
   * Hàng đã đăng ký theo khung mới: khung còn thì chỉnh giờ kết thúc, khung bị bỏ thì (khi admin đã xác nhận)
   * gỡ hàng và báo shop. Khung đang chạy không bao giờ bị bỏ vì khung mới áp từ ngày mai.
   */
  private async fitItems(tx: Tx, hours: HoursOf, force: boolean, now: Date): Promise<void> {
    const groups = await tx.flashSaleItem.groupBy({
      by: ['startAt', 'endAt'],
      where: { endAt: { gt: now } },
    });
    const orphans: Date[] = [];
    const moved: Slot[] = [];
    for (const g of groups) {
      const slot = slotStarting(g.startAt, hours);
      if (!slot) orphans.push(g.startAt);
      else if (slot.endAt.getTime() !== g.endAt.getTime()) moved.push(slot);
    }
    if (orphans.length) {
      const rows = await tx.flashSaleItem.findMany({
        where: { startAt: { in: orphans } },
        select: { startAt: true, productId: true, shopId: true, removedAt: true },
      });
      const live = rows.filter((r) => !r.removedAt);
      if (live.length && !force) {
        throw new AppError(
          409,
          'FLASH_SLOTS_IN_USE',
          'Có shop đã đăng ký hàng ở khung sắp bị bỏ. Bạn xác nhận để gỡ các hàng này và báo shop.',
          { ...affected(live) },
        );
      }
      await tx.flashSaleItem.deleteMany({ where: { startAt: { in: orphans } } });
      await this.notifyShops(tx, live);
    }
    for (const s of moved) {
      await tx.flashSaleItem.updateMany({
        where: { startAt: s.startAt },
        data: { endAt: s.endAt },
      });
    }
  }

  private async notifyShops(
    tx: Tx,
    rows: Array<{ startAt: Date; productId: string; shopId: string }>,
  ): Promise<void> {
    const byShop = new Map<string, typeof rows>();
    for (const r of rows) byShop.set(r.shopId, [...(byShop.get(r.shopId) ?? []), r]);
    const shops = await tx.shop.findMany({
      where: { id: { in: [...byShop.keys()] } },
      select: { id: true, ownerId: true },
    });
    for (const shop of shops) {
      const mine = byShop.get(shop.id)!;
      const slots = affected(mine).slots.map((s) => vnTime(s.startAt));
      await this.notifications.notify(tx, {
        userId: shop.ownerId,
        type: 'SHOP_FLASH_REMOVED',
        title: 'Khung Flash Sale đã đổi giờ',
        content: `Sàn đổi khung giờ Flash Sale nên hàng bạn đăng ký ở khung ${slots.join(', ')} đã được gỡ. Bạn đăng ký lại ở khung mới nhé.`,
        link: '/kenh-nguoi-ban/flash-sale',
      });
    }
  }
}

function affected(
  rows: Array<{ startAt: Date; productId: string; shopId: string }>,
): AffectedSlots {
  const slots = new Map<number, Set<string>>();
  for (const r of rows) {
    const t = r.startAt.getTime();
    slots.set(t, (slots.get(t) ?? new Set<string>()).add(r.productId));
  }
  const list = [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, products]) => ({ startAt: new Date(t), products: products.size }));
  return {
    slots: list,
    products: list.reduce((a, s) => a + s.products, 0),
    shops: new Set(rows.map((r) => r.shopId)).size,
  };
}
