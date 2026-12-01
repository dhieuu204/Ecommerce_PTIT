import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, type AuthUser } from '@san/nest-common';
import type { Permission } from '@san/shared';
import { PrismaService } from '../prisma.service';

/** Số việc đang chờ admin ở approval-service (RPT-03): chỉ có phần bộ quyền của người gọi được xem */
export interface ApprovalOverview {
  /** MODERATION */
  shopApplications?: number;
  affiliateApplications?: number;
  reports?: number;
  /** SUPPORT */
  disputes?: number;
  /** FINANCE */
  orderChecks?: number;
  withdrawals?: number;
  adjustments?: number;
}

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async pending(permissions: Permission[]): Promise<ApprovalOverview> {
    const out: ApprovalOverview = {};
    if (permissions.includes('MODERATION')) {
      [out.shopApplications, out.affiliateApplications, out.reports] = await Promise.all([
        this.prisma.shopApproval.count({ where: { status: 'PENDING' } }),
        this.prisma.affiliateApproval.count({ where: { type: 'REGISTER', status: 'PENDING' } }),
        this.prisma.violation.count({ where: { reporterId: { not: null }, status: 'PENDING' } }),
      ]);
    }
    if (permissions.includes('SUPPORT')) {
      out.disputes = await this.prisma.dispute.count({
        where: { type: 'RETURN', status: 'PENDING' },
      });
    }
    if (permissions.includes('FINANCE')) {
      [out.orderChecks, out.withdrawals, out.adjustments] = await Promise.all([
        this.prisma.orderCheck.count({ where: { status: 'PENDING' } }),
        this.prisma.withdrawalApproval.count({ where: { status: 'PENDING' } }),
        this.prisma.dispute.count({ where: { type: 'ADJUSTMENT', status: 'PENDING' } }),
      ]);
    }
    return out;
  }
}

@ApiTags('Admin: tổng quan')
@ApiBearerAuth()
@RequirePermissions('MODERATION', 'SUPPORT', 'FINANCE', 'SYSTEM')
@Controller('admin/overview')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  /** Số hồ sơ, báo cáo, tranh chấp, đơn lớn, rút tiền đang chờ, theo bộ quyền của người gọi */
  @Get()
  get(@CurrentUser() admin: AuthUser): Promise<ApprovalOverview> {
    return this.overview.pending(admin.permissions);
  }
}

/** Trang tổng quan của admin (RPT-03) */
@Module({
  controllers: [OverviewController],
  providers: [OverviewService],
})
export class OverviewModule {}
