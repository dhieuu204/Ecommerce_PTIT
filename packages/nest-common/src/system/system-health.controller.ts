import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import type { AuthUser } from '../auth/jwt';
import { writeAudit } from '../db/audit';
import type { AuditDb, TransactionRunner } from '../db/db-types';
import { AppError } from '../errors/app-error';
import { EventBus } from '../events/event-bus';
import { SAN_PRISMA } from '../options';
import { SystemHealthService, type SystemHealth } from './system-health.service';

export class ReplayFailedDto {
  /** Lý do gửi lại (đã sửa gì), ghi vào nhật ký thao tác */
  @ApiProperty({ example: 'Đã sửa lỗi thiếu cột, xử lý lại các tin bị lỗi' })
  @IsString({ message: 'Cần nhập lý do.' })
  @MinLength(5, { message: 'Lý do cần ít nhất 5 ký tự.' })
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  reason!: string;

  /** Chỉ gửi lại tin của một loại sự kiện; bỏ trống = mọi loại */
  @ApiPropertyOptional({ example: 'order.placed' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  event?: string;
}

/**
 * Sức khỏe hệ thống (tài liệu 22). Có sẵn ở cả 4 service qua SanCommonModule; trang Quản trị gọi thẳng
 * từng service mỗi 5 giây (không đi qua RabbitMQ hay marketplace, để vẫn xem được khi chúng gặp sự cố).
 */
@ApiTags('Sức khỏe hệ thống')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/system')
export class SystemHealthController {
  constructor(
    private readonly health: SystemHealthService,
    private readonly events: EventBus,
    @Inject(SAN_PRISMA) private readonly db: TransactionRunner<AuditDb>,
  ) {}

  /** Tình trạng bản service đã trả lời: database, RabbitMQ, outbox, job hẹn giờ */
  @Get('health')
  check(): Promise<SystemHealth> {
    return this.health.check();
  }

  /** Đưa tin trong hàng lỗi (.dlq) về hàng chính để xử lý lại; ghi nhật ký thao tác */
  @Post('failed-events/replay')
  @HttpCode(200)
  @ApiResponse({ status: 503, description: 'RABBITMQ_UNAVAILABLE: chưa kết nối RabbitMQ' })
  async replay(
    @Body() dto: ReplayFailedDto,
    @CurrentUser() admin: AuthUser,
  ): Promise<{ replayed: number }> {
    if (!this.events.connected) {
      throw new AppError(503, 'RABBITMQ_UNAVAILABLE', 'Chưa kết nối RabbitMQ, chưa gửi lại được.');
    }
    const replayed = await this.events.replayFailed(dto.event);
    await this.db.$transaction((tx) =>
      writeAudit(tx, {
        actor: admin,
        action: 'REPLAY_FAILED_EVENTS',
        targetType: 'QUEUE',
        targetId: dto.event ?? 'ALL',
        reason: dto.reason,
        after: { replayed },
      }),
    );
    return { replayed };
  }
}
