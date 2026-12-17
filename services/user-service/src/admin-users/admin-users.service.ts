import { Injectable, Logger } from '@nestjs/common';
import { AppError, skipTake, toPage, writeAudit, type AuthUser } from '@san/nest-common';
import type { Page, Permission } from '@san/shared';
import { AppConfig } from '../config';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma.service';
import { SessionService } from '../sessions/session.service';
import type { Prisma, User } from '../../generated/prisma';
import type {
  CreateStaffDto,
  ListUsersQuery,
  LockUserDto,
  SetPermissionsDto,
  UserIdsQuery,
} from './dto/admin-users.dto';

/** Một dòng trong danh sách người dùng */
export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  status: User['status'];
  permissions: Permission[];
  hasGoogle: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/** Số người dùng cho trang tổng quan (RPT-03) */
export interface UsersOverview {
  active: number;
  locked: number;
  /** Đăng ký trong 7 ngày gần nhất */
  newThisWeek: number;
}

/** Chi tiết một người dùng cho admin */
export interface UserDetail extends UserRow {
  phone: string | null;
  lockReason: string | null;
  /** Số thiết bị đang đăng nhập */
  activeSessions: number;
}

function row(u: User): UserRow {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    status: u.status,
    permissions: u.permissions,
    hasGoogle: u.googleId !== null,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

/** Admin quản lý người dùng và bộ quyền (ACC-05). Mọi thao tác ghi nhật ký. */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  async list(q: ListUsersQuery): Promise<Page<UserRow>> {
    const where: Prisma.UserWhereInput = {
      status: q.status,
      ...(q.permission ? { permissions: { has: q.permission } } : {}),
      ...(q.kind ? { NOT: { permissions: { isEmpty: q.kind === 'STAFF' } } } : {}),
      ...(q.q
        ? {
            OR: [
              { email: { contains: q.q, mode: 'insensitive' } },
              { fullName: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(items.map(row), total, q);
  }

  async overview(now = new Date()): Promise<UsersOverview> {
    const [active, locked, newThisWeek] = await Promise.all([
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { status: 'LOCKED' } }),
      this.prisma.user.count({
        where: {
          status: 'ACTIVE',
          createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) },
        },
      }),
    ]);
    return { active, locked, newThisWeek };
  }

  /** Mã tài khoản đang hoạt động, xếp theo mã để lấy tiếp được */
  async activeIds(q: UserIdsQuery): Promise<{ ids: string[] }> {
    const rows = await this.prisma.user.findMany({
      // Thông báo gửi nhóm là cho khách, không gửi tài khoản quản trị (tài liệu 28)
      where: {
        status: 'ACTIVE',
        permissions: { isEmpty: true },
        ...(q.after ? { id: { gt: q.after } } : {}),
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: q.limit ?? 1000,
    });
    return { ids: rows.map((u) => u.id) };
  }

  async detail(userId: string): Promise<UserDetail> {
    const user = await this.find(userId);
    const activeSessions = await this.prisma.session.count({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    return { ...row(user), phone: user.phone, lockReason: user.lockReason, activeSessions };
  }

  /**
   * Đặt lại toàn bộ bộ quyền. Không tự bỏ SYSTEM của mình (409 CANNOT_REMOVE_OWN_SYSTEM), để hệ thống
   * luôn còn người quản trị. Bỏ bớt quyền → thu hồi mọi phiên của người đó (vé hiện tại hết hạn trong 15 phút).
   */
  async setPermissions(
    admin: AuthUser,
    userId: string,
    dto: SetPermissionsDto,
  ): Promise<UserDetail> {
    const user = await this.find(userId);
    if (user.permissions.length === 0) {
      throw new AppError(
        409,
        'NOT_STAFF',
        'Không cấp quyền quản trị cho tài khoản khách. Hãy tạo tài khoản nhân viên riêng.',
      );
    }
    if (admin.id === userId && !dto.permissions.includes('SYSTEM')) {
      throw new AppError(
        409,
        'CANNOT_REMOVE_OWN_SYSTEM',
        'Bạn không thể tự bỏ bộ quyền Quản trị hệ thống của chính mình.',
      );
    }
    const removed = user.permissions.some((p) => !dto.permissions.includes(p));
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { permissions: dto.permissions } });
      if (removed) await this.sessions.revokeAll(userId, tx);
      await writeAudit(tx, {
        actor: admin,
        action: 'SET_PERMISSIONS',
        targetType: 'USER',
        targetId: userId,
        reason: dto.reason,
        before: { permissions: user.permissions },
        after: { permissions: dto.permissions },
      });
    });
    return this.detail(userId);
  }

  /**
   * Tạo tài khoản nhân viên quản trị (tài liệu 28): email riêng, chưa có mật khẩu; gửi thư mời đặt mật khẩu bằng
   * "Quên mật khẩu" ở trang đăng nhập quản trị. Thư gửi lỗi vẫn giữ tài khoản (inviteSent = false, admin báo tay).
   */
  async createStaff(
    admin: AuthUser,
    dto: CreateStaffDto,
  ): Promise<UserDetail & { inviteSent: boolean }> {
    const taken = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (taken) {
      throw new AppError(
        409,
        'EMAIL_TAKEN',
        'Email này đã có tài khoản. Nhân viên cần một email riêng chưa đăng ký.',
      );
    }
    const staff = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          permissions: dto.permissions,
          status: 'ACTIVE',
        },
      });
      await writeAudit(tx, {
        actor: admin,
        action: 'CREATE_STAFF',
        targetType: 'USER',
        targetId: created.id,
        reason: dto.reason,
        after: { email: created.email, permissions: created.permissions },
      });
      return created;
    });
    let inviteSent = true;
    try {
      const link = `${this.config.webUrl}/quan-tri/quen-mat-khau?email=${encodeURIComponent(staff.email)}`;
      await this.mail.send({
        to: staff.email,
        subject: 'Bạn được cấp tài khoản quản trị sàn',
        body: {
          title: 'Tài khoản quản trị của bạn đã sẵn sàng',
          name: staff.fullName,
          lines: [
            `${admin.name} đã tạo tài khoản quản trị cho bạn với email ${staff.email}.`,
            'Bấm nút dưới đây, nhập email này để nhận mã 6 số rồi đặt mật khẩu lần đầu. Sau đó đăng nhập ở trang đăng nhập của sàn như mọi người, hệ thống tự đưa bạn vào khu Quản trị.',
          ],
          button: { label: 'Đặt mật khẩu', url: link },
          note: 'Tài khoản này chỉ dùng cho việc quản trị, không dùng để mua hàng hay mở shop.',
        },
      });
    } catch (e) {
      inviteSent = false;
      this.logger.error(`Không gửi được thư mời nhân viên: ${(e as Error).message}`);
    }
    return { ...(await this.detail(staff.id)), inviteSent };
  }

  /** Khóa tài khoản: không đăng nhập được, mọi phiên bị thu hồi. Không tự khóa mình. */
  async lock(admin: AuthUser, userId: string, dto: LockUserDto): Promise<UserDetail> {
    const user = await this.find(userId);
    if (admin.id === userId) {
      throw new AppError(409, 'CANNOT_LOCK_SELF', 'Bạn không thể tự khóa tài khoản của mình.');
    }
    if (user.status === 'LOCKED') {
      throw new AppError(409, 'ALREADY_LOCKED', 'Tài khoản này đang bị khóa.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { status: 'LOCKED', lockReason: dto.reason },
      });
      await this.sessions.revokeAll(userId, tx);
      await writeAudit(tx, {
        actor: admin,
        action: 'LOCK_USER',
        targetType: 'USER',
        targetId: userId,
        reason: dto.reason,
        before: { status: user.status },
        after: { status: 'LOCKED' },
      });
    });
    return this.detail(userId);
  }

  /**
   * Mở khóa. Bảng users không lưu trạng thái trước khi khóa, nên suy ra: người đã từng đăng nhập
   * hoặc đã gộp Google (đã chứng minh là chủ email) → ACTIVE; còn lại → UNVERIFIED (nhập mã như mới đăng ký).
   */
  async unlock(admin: AuthUser, userId: string, dto: LockUserDto): Promise<UserDetail> {
    const user = await this.find(userId);
    if (user.status !== 'LOCKED') {
      throw new AppError(409, 'NOT_LOCKED', 'Tài khoản này không bị khóa.');
    }
    const status = user.lastLoginAt || user.googleId ? 'ACTIVE' : 'UNVERIFIED';
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { status, lockReason: null },
      });
      await tx.loginFailure.deleteMany({ where: { userId } });
      await writeAudit(tx, {
        actor: admin,
        action: 'UNLOCK_USER',
        targetType: 'USER',
        targetId: userId,
        reason: dto.reason,
        before: { status: 'LOCKED', lockReason: user.lockReason },
        after: { status },
      });
    });
    return this.detail(userId);
  }

  private async find(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.');
    return user;
  }
}
