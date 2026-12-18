import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '@san/nest-common';
import {
  ADMIN_ALERT_CREATED,
  NOTIFICATION_CREATED,
  type AdminAlertCreatedPayload,
  type NotificationCreatedPayload,
} from '@san/shared';
import { AppConfig } from '../config';
import { MailService, type MailMessage } from '../mail/mail.service';
import type { Prisma } from '../../generated/prisma';

type Tx = Prisma.TransactionClient;

/** Tên bộ quyền trong chân thư của admin */
const PERMISSION_NAMES: Record<string, string> = {
  MODERATION: 'Kiểm duyệt',
  SUPPORT: 'Hỗ trợ',
  FINANCE: 'Tài chính',
  SYSTEM: 'Hệ thống',
};

/**
 * Email thông báo (P6 MSG-02; tài liệu 26). user-service giữ địa chỉ email, bộ quyền và hộp thư gửi nên gửi thay
 * các service khác:
 * - `notification.created` (marketplace): gửi khi `email = true`, tài khoản còn hoạt động và người nhận chưa tắt
 *   nhóm email của thông báo.
 * - `admin_alert.created` (việc chờ admin): gửi mỗi admin đang hoạt động có ít nhất một bộ quyền cần, chưa tắt
 *   nhóm "Quản trị", một thư.
 * Nhận trùng thì inbox bỏ qua. Gửi lỗi thì ném lỗi để sự kiện được thử lại.
 */
@Injectable()
export class NotificationMailEvents implements OnModuleInit {
  private readonly logger = new Logger(NotificationMailEvents.name);

  constructor(
    private readonly events: EventBus,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(NOTIFICATION_CREATED, async (p, tx: Tx) => {
      await this.handle(p, tx);
    });
    this.events.subscribe(ADMIN_ALERT_CREATED, async (p, tx: Tx) => {
      await this.handleAdminAlert(p, tx);
    });
  }

  /** Trả true nếu đã gửi mail */
  async handle(p: NotificationCreatedPayload, tx: Tx): Promise<boolean> {
    if (!p.email) return false;
    const user = await tx.user.findUnique({
      where: { id: p.userId },
      select: { email: true, fullName: true, status: true, mutedEmailGroups: true },
    });
    if (!user) {
      this.logger.warn(`Không gửi mail thông báo ${p.type}: không có tài khoản ${p.userId}.`);
      return false;
    }
    if (user.status !== 'ACTIVE') return false;
    if (p.group && user.mutedEmailGroups.includes(p.group)) return false;
    await this.mail.send({
      to: user.email,
      ...this.compose(
        p,
        user.fullName,
        'Bạn nhận được email này vì có cập nhật quan trọng trên tài khoản. Tắt bớt loại email ở Tài khoản › Hồ sơ › Email thông báo.',
      ),
    });
    return true;
  }

  /**
   * Gửi việc chờ cho admin; trả số thư đã gửi. Mỗi người một thư: một người lỗi thì vẫn gửi người khác; chỉ ném
   * lỗi (để thử lại cả sự kiện) khi không gửi được cho ai, tránh gửi trùng cho người đã nhận.
   */
  async handleAdminAlert(p: AdminAlertCreatedPayload, tx: Tx): Promise<number> {
    const admins = await tx.user.findMany({
      where: {
        status: 'ACTIVE',
        permissions: { hasSome: p.permissions },
        NOT: { mutedEmailGroups: { has: 'ADMIN' } },
      },
      select: { email: true, fullName: true, permissions: true },
    });
    if (admins.length === 0) {
      this.logger.warn(`Việc chờ ${p.ref} (${p.permissions.join(', ')}): không có admin nào nhận.`);
      return 0;
    }
    let sent = 0;
    let lastError: Error | null = null;
    for (const admin of admins) {
      const roles = admin.permissions
        .filter((x) => p.permissions.includes(x))
        .map((x) => PERMISSION_NAMES[x] ?? x)
        .join(', ');
      try {
        await this.mail.send({
          to: admin.email,
          ...this.compose(
            p,
            admin.fullName,
            `Bạn nhận được email này vì tài khoản có bộ quyền quản trị ${roles}. Tắt ở Tài khoản › Hồ sơ › Email thông báo.`,
            'Mở trang xử lý',
          ),
        });
        sent++;
      } catch (e) {
        lastError = e as Error;
        this.logger.error(`Không gửi được việc chờ ${p.ref} cho một admin: ${lastError.message}`);
      }
    }
    if (sent === 0 && lastError) throw lastError;
    return sent;
  }

  /** Nội dung mail theo khung chung: tiêu đề, lời chào, nội dung, nút mở đúng trang trên web, chân thư */
  compose(
    p: { title: string; content: string; link: string | null },
    name: string | null,
    note: string,
    action = 'Xem chi tiết',
  ): Omit<MailMessage, 'to'> {
    const url = p.link ? `${this.config.webUrl.replace(/\/$/, '')}${p.link}` : null;
    return {
      subject: p.title,
      body: {
        title: p.title,
        name,
        lines: [p.content],
        button: url ? { label: action, url } : undefined,
        note,
      },
    };
  }
}
