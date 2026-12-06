import { Injectable } from '@nestjs/common';
import {
  AppError,
  skipTake,
  toPage,
  writeAudit,
  type AuthUser,
  type PageQuery,
} from '@san/nest-common';
import type { Page } from '@san/shared';
import { UserClient } from '../clients/user.client';
import { PrismaService } from '../prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { Prisma, type Announcement } from '../../generated/prisma';
import type { Audience, CreateAnnouncementDto } from './dto/announcements.dto';

/** Một lần gửi thông báo nhóm */
export interface AnnouncementView {
  id: string;
  audience: Audience;
  title: string;
  content: string;
  link: string | null;
  recipientCount: number;
  /** Số người đã đọc */
  readCount: number;
  recalledAt: Date | null;
  createdByName: string;
  createdAt: Date;
}

/** Số dòng ghi mỗi câu lệnh */
const CHUNK = 1000;

/**
 * Thông báo admin gửi cho một nhóm (MSG-03), chỉ hiện trong app. Danh sách người nhận chốt lúc gửi: người mua,
 * người bán, cộng tác viên lấy ở marketplace, mọi người dùng hỏi user-service. Ghi thông báo của cả nhóm trong
 * một giao dịch (gửi lỗi thì không ai nhận), xong mới báo realtime.
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserClient,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Số người sẽ nhận */
  async size(authorization: string, audience: Audience): Promise<{ count: number }> {
    return { count: (await this.recipients(authorization, audience)).length };
  }

  /** Gửi. Cùng Idempotency-Key thì trả lần gửi cũ, không gửi lại */
  async create(
    admin: AuthUser,
    authorization: string,
    dto: CreateAnnouncementDto,
    requestKey: string | undefined,
  ): Promise<AnnouncementView> {
    if (!requestKey || requestKey.length > 64) {
      throw new AppError(
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
        'Thiếu mã chống gửi lặp (Idempotency-Key).',
      );
    }
    const replay = await this.replay(admin, requestKey);
    if (replay) return replay;
    const userIds = await this.recipients(authorization, dto.audience);
    if (userIds.length === 0) {
      throw new AppError(409, 'NO_RECIPIENTS', 'Nhóm này hiện chưa có ai để gửi.');
    }
    let row: Announcement;
    try {
      row = await this.prisma.$transaction(
        async (tx) => {
          const a = await tx.announcement.create({
            data: {
              audience: dto.audience,
              title: dto.title,
              content: dto.content,
              link: dto.link ?? null,
              recipientCount: userIds.length,
              createdBy: admin.id,
              createdByName: admin.name.slice(0, 100),
              requestKey,
            },
          });
          for (let i = 0; i < userIds.length; i += CHUNK) {
            await tx.notification.createMany({
              data: userIds.slice(i, i + CHUNK).map((userId) => ({
                userId,
                type: 'ANNOUNCEMENT',
                title: dto.title,
                content: dto.content,
                link: dto.link ?? null,
                announcementId: a.id,
                // Khu hiện thông báo theo nhóm nhận (tài liệu 28)
                area:
                  dto.audience === 'SELLERS'
                    ? 'SELLER'
                    : dto.audience === 'AFFILIATES'
                      ? 'AFFILIATE'
                      : 'BUYER',
              })),
              skipDuplicates: true,
            });
          }
          await writeAudit(tx, {
            actor: admin,
            action: 'SEND_ANNOUNCEMENT',
            targetType: 'ANNOUNCEMENT',
            targetId: a.id,
            after: { audience: dto.audience, title: dto.title, recipients: userIds.length },
          });
          return a;
        },
        { timeout: 60_000 },
      );
    } catch (e) {
      // Bấm hai lần cùng lúc: lần kia đã gửi
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.replay(admin, requestKey);
        if (again) return again;
      }
      throw e;
    }
    this.realtime.emitToUsers(userIds, 'notification:refresh', {});
    return view(row, 0);
  }

  async list(q: PageQuery): Promise<Page<AnnouncementView>> {
    const [rows, total] = await Promise.all([
      this.prisma.announcement.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.announcement.count(),
    ]);
    const reads = await this.reads(rows.map((r) => r.id));
    return toPage(
      rows.map((r) => view(r, reads.get(r.id) ?? 0)),
      total,
      q,
    );
  }

  /** Thu hồi: xóa khỏi hộp thông báo của mọi người. Giữ số người đã đọc tới lúc thu hồi trong nhật ký */
  async recall(admin: AuthUser, id: string): Promise<AnnouncementView> {
    const found = await this.prisma.announcement.findUnique({ where: { id } });
    if (!found) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông báo.');
    const { row, userIds } = await this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.announcement.updateMany({
          where: { id, recalledAt: null },
          data: { recalledAt: new Date() },
        });
        if (count === 0) {
          throw new AppError(409, 'ALREADY_RECALLED', 'Thông báo này đã thu hồi.');
        }
        const sent = await tx.notification.findMany({
          where: { announcementId: id },
          select: { userId: true, readAt: true },
        });
        await tx.notification.deleteMany({ where: { announcementId: id } });
        await writeAudit(tx, {
          actor: admin,
          action: 'RECALL_ANNOUNCEMENT',
          targetType: 'ANNOUNCEMENT',
          targetId: id,
          before: { title: found.title, read: sent.filter((n) => n.readAt).length },
          after: { recalled: true },
        });
        return {
          row: await tx.announcement.findUniqueOrThrow({ where: { id } }),
          userIds: sent.map((n) => n.userId),
        };
      },
      { timeout: 60_000 },
    );
    this.realtime.emitToUsers(userIds, 'notification:refresh', {});
    return view(row, 0);
  }

  /** Người nhận của nhóm (bỏ trùng) */
  private async recipients(authorization: string, audience: Audience): Promise<string[]> {
    if (audience === 'ALL') return this.users.activeUserIds(authorization);
    if (audience === 'BUYERS') {
      const rows = await this.prisma.order.findMany({
        distinct: ['buyerId'],
        select: { buyerId: true },
      });
      return rows.map((r) => r.buyerId);
    }
    if (audience === 'SELLERS') {
      const rows = await this.prisma.shop.findMany({
        where: { status: { in: ['ACTIVE', 'SUSPENDED'] } },
        select: { ownerId: true },
      });
      return rows.map((r) => r.ownerId);
    }
    const rows = await this.prisma.affiliate.findMany({
      where: { status: 'ACTIVE' },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  private async replay(admin: AuthUser, requestKey: string): Promise<AnnouncementView | null> {
    const row = await this.prisma.announcement.findUnique({ where: { requestKey } });
    if (!row) return null;
    if (row.createdBy !== admin.id) {
      throw new AppError(
        409,
        'IDEMPOTENCY_KEY_REUSED',
        'Mã yêu cầu đã được dùng, bạn tải lại trang rồi thử lại.',
      );
    }
    return view(row, (await this.reads([row.id])).get(row.id) ?? 0);
  }

  private async reads(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.notification.groupBy({
      by: ['announcementId'],
      where: { announcementId: { in: ids }, readAt: { not: null } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.announcementId!, r._count._all]));
  }
}

function view(a: Announcement, readCount: number): AnnouncementView {
  return {
    id: a.id,
    audience: a.audience,
    title: a.title,
    content: a.content,
    link: a.link,
    recipientCount: a.recipientCount,
    readCount,
    recalledAt: a.recalledAt,
    createdByName: a.createdByName,
    createdAt: a.createdAt,
  };
}
