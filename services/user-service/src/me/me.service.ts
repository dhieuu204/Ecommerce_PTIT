import { Injectable } from '@nestjs/common';
import { AppError, EventBus, type AuthUser } from '@san/nest-common';
import {
  NOTIFICATION_GROUPS,
  USER_PROFILE_UPDATED,
  type NotificationGroup,
  type Permission,
} from '@san/shared';
import { AppConfig } from '../config';
import { checkPassword, hashPassword } from '../common/password';
import { PrismaService } from '../prisma.service';
import { SessionService } from '../sessions/session.service';
import type { User } from '../../generated/prisma';
import type { ChangePasswordDto, NotificationSettingsDto, UpdateProfileDto } from './dto/me.dto';

/** Cài đặt email thông báo (tài liệu 26) */
export interface NotificationSettings {
  /** Nhóm không nhận email; rỗng = nhận đủ */
  mutedEmailGroups: NotificationGroup[];
}

/** Hồ sơ trả cho chính chủ */
export interface Profile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  /** YYYY-MM-DD */
  birthday: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  /** Ảnh đại diện; null = chưa có (ACC-06) */
  avatarUrl: string | null;
  /** Email mới đang chờ xác minh (ACC-07) */
  pendingEmail: string | null;
  status: 'UNVERIFIED' | 'ACTIVE' | 'LOCKED';
  permissions: Permission[];
  /** Đã có mật khẩu (false: chỉ đăng nhập bằng Google, đổi mật khẩu thì bỏ trống mật khẩu hiện tại) */
  hasPassword: boolean;
  /** Đã gộp tài khoản Google */
  hasGoogle: boolean;
  createdAt: Date;
}

export function toProfile(u: User): Profile {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    birthday: u.birthday ? u.birthday.toISOString().slice(0, 10) : null,
    gender: u.gender,
    avatarUrl: u.avatarUrl,
    pendingEmail: u.pendingEmail,
    status: u.status,
    permissions: u.permissions,
    hasPassword: u.passwordHash !== null,
    hasGoogle: u.googleId !== null,
    createdAt: u.createdAt,
  };
}

/** Hồ sơ của tôi, đổi mật khẩu (ACC-03, ACC-04) */
@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly config: AppConfig,
    private readonly events: EventBus,
  ) {}

  async get(userId: string): Promise<Profile> {
    return toProfile(await this.find(userId));
  }

  /**
   * Sửa hồ sơ. Đổi họ tên thì web gọi /auth/refresh để vé đăng nhập mang tên mới. Đổi họ tên hoặc ảnh thì báo
   * marketplace (USER_PROFILE_UPDATED) để đánh giá và chat hiện theo.
   */
  async update(userId: string, dto: UpdateProfileDto): Promise<Profile> {
    const before = await this.find(userId);
    if (dto.birthday && new Date(dto.birthday) > new Date()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
        fields: { birthday: 'Ngày sinh không được ở tương lai.' },
      });
    }
    if (dto.avatarUrl) this.checkAvatar(userId, dto.avatarUrl);
    const user = await this.prisma.$transaction(async (tx) => {
      const after = await tx.user.update({
        where: { id: userId },
        data: {
          fullName: dto.fullName,
          phone: dto.phone,
          birthday:
            dto.birthday === undefined
              ? undefined
              : dto.birthday && new Date(`${dto.birthday}T00:00:00Z`),
          gender: dto.gender,
          avatarUrl: dto.avatarUrl,
        },
      });
      if (after.fullName !== before.fullName || after.avatarUrl !== before.avatarUrl) {
        await this.events.publish(tx, USER_PROFILE_UPDATED, {
          userId,
          fullName: after.fullName,
          avatarUrl: after.avatarUrl,
          version: after.updatedAt.getTime(),
        });
      }
      return after;
    });
    return toProfile(user);
  }

  /** Ảnh phải do chính người này tải lên kho ảnh của sàn (POST /uploads/avatar ở marketplace) */
  private checkAvatar(userId: string, url: string): void {
    const prefix = `${this.config.publicFileUrl}/${this.config.publicBucket}/avatars/${userId}/`;
    if (
      !url.startsWith(prefix) ||
      !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(url.slice(prefix.length))
    ) {
      throw new AppError(400, 'INVALID_AVATAR', 'Ảnh đại diện phải được tải lên từ trang này.');
    }
  }

  /**
   * Đổi mật khẩu. Có mật khẩu thì phải nhập đúng mật khẩu hiện tại (sai → 400 WRONG_PASSWORD);
   * tài khoản chỉ có Google thì đặt lần đầu. Xong thì đăng xuất các thiết bị khác, giữ thiết bị đang dùng.
   */
  async changePassword(me: AuthUser, dto: ChangePasswordDto): Promise<void> {
    const user = await this.find(me.id);
    if (user.passwordHash) {
      const ok = dto.currentPassword
        ? await checkPassword(dto.currentPassword, user.passwordHash)
        : false;
      if (!ok) throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.');
    }
    const passwordHash = await hashPassword(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: me.id }, data: { passwordHash } });
      await this.sessions.revokeAll(me.id, tx, me.sessionId);
    });
  }

  /** Nhóm email đang tắt (tài liệu 26) */
  async notificationSettings(userId: string): Promise<NotificationSettings> {
    const user = await this.find(userId);
    return { mutedEmailGroups: user.mutedEmailGroups };
  }

  /** Lưu nhóm email tắt (bỏ trùng, giữ thứ tự cố định) */
  async updateNotificationSettings(
    userId: string,
    dto: NotificationSettingsDto,
  ): Promise<NotificationSettings> {
    await this.find(userId);
    const muted = NOTIFICATION_GROUPS.filter((g) => dto.mutedEmailGroups.includes(g));
    await this.prisma.user.update({ where: { id: userId }, data: { mutedEmailGroups: muted } });
    return { mutedEmailGroups: muted };
  }

  private async find(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
    return user;
  }
}
