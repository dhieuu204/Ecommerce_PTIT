import { Injectable } from '@nestjs/common';
import { auditIds, auditKey, type AuditTarget, type AuditTargetNamer } from '@san/nest-common';
import { PrismaService } from './prisma.service';

/** Tên đối tượng trong nhật ký thao tác của user-service (QT-25): người dùng → họ tên */
@Injectable()
export class UserAuditNames implements AuditTargetNamer {
  constructor(private readonly prisma: PrismaService) {}

  async names(targets: AuditTarget[]): Promise<Map<string, string>> {
    const ids = auditIds(targets, 'USER');
    if (ids.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    return new Map(users.map((u) => [auditKey('USER', u.id), u.fullName]));
  }
}
