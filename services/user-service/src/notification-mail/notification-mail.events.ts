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

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Màu thương hiệu viết thẳng vì email không đọc được class Tailwind (P6 số 7): cam chính, chữ đậm */
const BRAND = '#EE4D2D';
const INK = '#1F2937';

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
      select: { email: true, status: true, mutedEmailGroups: true },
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
        'Bạn nhận được email này vì có cập nhật quan trọng trên tài khoản của bạn. Tắt bớt loại email ở Tài khoản → Hồ sơ → Email thông báo.',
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
      select: { email: true, permissions: true },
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
            `Bạn nhận được email này vì tài khoản có bộ quyền quản trị ${roles}. Tắt ở Tài khoản → Hồ sơ → Email thông báo.`,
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

  /** Nội dung mail: tiêu đề, nội dung, nút mở đúng trang trên web, chân thư */
  compose(
    p: { title: string; content: string; link: string | null },
    footer: string,
    action = 'Xem chi tiết',
  ): Omit<MailMessage, 'to'> {
    const url = p.link ? `${this.config.webUrl.replace(/\/$/, '')}${p.link}` : null;
    const text = [p.content, url ? `${action}: ${url}` : null, footer].filter(Boolean).join('\n\n');
    const button = url
      ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="background:${BRAND};color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(action)}</a></p>`
      : '';
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:${INK};line-height:1.6;max-width:560px">
<h2 style="color:${BRAND};font-size:18px;margin:0 0 12px">${escapeHtml(p.title)}</h2>
<p style="margin:0">${escapeHtml(p.content)}</p>
${button}
<p style="color:#6b7280;font-size:12px;margin-top:24px">${escapeHtml(footer)}</p>
</div>`;
    return { subject: p.title, text, html };
  }
}
