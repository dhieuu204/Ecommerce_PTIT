import { Injectable, Logger } from '@nestjs/common';
import { AppError, type AuthUser } from '@san/nest-common';
import { CodeService } from '../auth/code.service';
import { checkPassword } from '../common/password';
import { AppConfig } from '../config';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma.service';
import { SessionService } from '../sessions/session.service';
import { Prisma, type User } from '../../generated/prisma';
import type { ConfirmEmailChangeDto, StartEmailChangeDto } from './dto/me.dto';
import { toProfile, type Profile } from './me.service';

/** "an.nguyen@gmail.com" → "an***@gmail.com" (ghi trong mail gửi email cũ) */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, Math.min(2, Math.max(1, name.length - 1)))}***@${domain}`;
}

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const emailTaken = () =>
  new AppError(409, 'EMAIL_TAKEN', 'Email này đã có tài khoản khác dùng.', {
    fields: { newEmail: 'Email này đã có tài khoản khác dùng.' },
  });

/**
 * Đổi email đăng nhập (ACC-07): gửi mã tới cả email cũ (chứng minh chủ tài khoản) và email mới (chứng minh
 * email có thật), nhập đủ hai mã mới đổi. Đổi xong thì đăng xuất các thiết bị khác và báo về email cũ.
 */
@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
    private readonly sessions: SessionService,
  ) {}

  async start(me: AuthUser, dto: StartEmailChangeDto): Promise<Profile> {
    const user = await this.find(me.id);
    const newEmail = dto.newEmail;
    if (newEmail === user.email) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { newEmail: 'Email mới phải khác email đang dùng.' },
      });
    }
    // Tài khoản có mật khẩu phải nhập lại mật khẩu (máy đang mở sẵn thì người khác không đổi được)
    if (user.passwordHash) {
      const ok = dto.password ? await checkPassword(dto.password, user.passwordHash) : false;
      if (!ok) throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu không đúng.');
    }
    if (await this.prisma.user.findUnique({ where: { email: newEmail } })) throw emailTaken();

    const wait = await this.codes.cooldownLeft(user.id, 'CHANGE_EMAIL_NEW');
    if (wait > 0 && user.pendingEmail === newEmail) {
      throw new AppError(429, 'RESEND_TOO_SOON', `Bạn chờ ${wait} giây rồi gửi lại mã.`, {
        retryAfter: wait,
      });
    }
    if (await this.codes.hourlyLimitReached()) {
      throw new AppError(
        429,
        'TOO_MANY_CODES',
        'Hệ thống đang gửi quá nhiều mã, bạn thử lại sau ít phút.',
      );
    }

    const [oldCode, newCode, updated] = await this.prisma.$transaction(async (tx) => [
      await this.codes.issue(tx, user.id, 'CHANGE_EMAIL_OLD'),
      await this.codes.issue(tx, user.id, 'CHANGE_EMAIL_NEW'),
      await tx.user.update({ where: { id: user.id }, data: { pendingEmail: newEmail } }),
    ]);
    const minutes = this.config.codeTtlMinutes;
    try {
      await this.mail.send({
        to: user.email,
        subject: `${oldCode} là mã xác nhận đổi email đăng nhập`,
        body: {
          title: 'Xác nhận đổi email đăng nhập',
          name: user.fullName,
          lines: [
            `Tài khoản của bạn vừa có yêu cầu đổi email đăng nhập sang ${maskEmail(newEmail)}. Mã xác nhận:`,
          ],
          code: oldCode,
          after: [`Mã có hiệu lực trong ${minutes} phút.`],
          note: 'Nếu không phải bạn yêu cầu, đừng đưa mã này cho ai và hãy đổi mật khẩu ngay.',
        },
      });
      await this.mail.send({
        to: newEmail,
        subject: `${newCode} là mã xác minh email mới của bạn`,
        body: {
          title: 'Xác minh email mới',
          name: user.fullName,
          lines: ['Nhập mã dưới đây để xác minh đây là email mới của tài khoản:'],
          code: newCode,
          after: [`Mã có hiệu lực trong ${minutes} phút.`],
          note: 'Nếu bạn không đổi email trên sàn, hãy bỏ qua email này.',
        },
      });
    } catch (e) {
      this.logger.error(`Không gửi được mail đổi email: ${(e as Error).message}`);
      throw new AppError(503, 'MAIL_SEND_FAILED', 'Chưa gửi được email. Bạn thử lại sau ít phút.');
    }
    return toProfile(updated);
  }

  /** Nhập đủ hai mã: đổi email, đăng xuất các thiết bị khác, báo về email cũ */
  async confirm(me: AuthUser, dto: ConfirmEmailChangeDto): Promise<Profile> {
    const user = await this.find(me.id);
    if (!user.pendingEmail) {
      throw new AppError(409, 'NO_PENDING_EMAIL', 'Bạn chưa yêu cầu đổi email, hãy bắt đầu lại.');
    }
    await this.codes.consumeAll(user.id, [
      { purpose: 'CHANGE_EMAIL_OLD', code: dto.oldCode, field: 'oldCode' },
      { purpose: 'CHANGE_EMAIL_NEW', code: dto.newCode, field: 'newCode' },
    ]);
    let updated: User;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.user.update({
          where: { id: user.id },
          data: { email: user.pendingEmail!, pendingEmail: null },
        });
        await this.sessions.revokeAll(user.id, tx, me.sessionId);
        return row;
      });
    } catch (e) {
      // Có người vừa đăng ký bằng email này giữa lúc chờ mã
      throw isUniqueViolation(e) ? emailTaken() : e;
    }
    try {
      await this.mail.send({
        to: user.email,
        subject: 'Email đăng nhập của bạn đã đổi',
        body: {
          title: 'Email đăng nhập đã được đổi',
          name: user.fullName,
          lines: [
            `Email đăng nhập tài khoản của bạn đã đổi sang ${maskEmail(updated.email)}. Các thiết bị khác đã được đăng xuất.`,
          ],
          note: 'Nếu không phải bạn thực hiện, hãy liên hệ sàn ngay.',
        },
      });
    } catch (e) {
      this.logger.error(`Không gửi được mail báo đã đổi email: ${(e as Error).message}`);
    }
    return toProfile(updated);
  }

  /** Bỏ yêu cầu đang chờ: xóa email chờ và mã chưa dùng */
  async cancel(me: AuthUser): Promise<Profile> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.verificationCode.deleteMany({
        where: {
          userId: me.id,
          purpose: { in: ['CHANGE_EMAIL_OLD', 'CHANGE_EMAIL_NEW'] },
          usedAt: null,
        },
      });
      return tx.user.update({ where: { id: me.id }, data: { pendingEmail: null } });
    });
    return toProfile(updated);
  }

  private async find(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
    return user;
  }
}
