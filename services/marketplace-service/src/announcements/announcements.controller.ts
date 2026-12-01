import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  PageQuery,
  ParseIdPipe,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import type { Page } from '@san/shared';
import { AnnouncementsService, type AnnouncementView } from './announcements.service';
import { AudienceQuery, CreateAnnouncementDto } from './dto/announcements.dto';

/** Thông báo gửi nhóm (MSG-03): bộ quyền SYSTEM, chỉ hiện trong app, ghi nhật ký */
@ApiTags('Admin: thông báo gửi nhóm')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  /** Các lần đã gửi, mới nhất trước, kèm số người nhận và số người đã đọc */
  @Get()
  list(@Query() q: PageQuery): Promise<Page<AnnouncementView>> {
    return this.announcements.list(q);
  }

  /** Số người sẽ nhận nếu gửi cho nhóm này bây giờ */
  @Get('audience')
  @ApiResponse({ status: 503, description: 'USER_SERVICE_UNAVAILABLE' })
  size(
    @Headers('authorization') authorization: string,
    @Query() q: AudienceQuery,
  ): Promise<{ count: number }> {
    return this.announcements.size(authorization, q.audience);
  }

  /** Gửi. Header Idempotency-Key bắt buộc: gửi lại cùng mã thì trả lần đã gửi */
  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 400, description: 'IDEMPOTENCY_KEY_REQUIRED, VALIDATION_ERROR' })
  @ApiResponse({ status: 409, description: 'NO_RECIPIENTS, IDEMPOTENCY_KEY_REUSED' })
  @ApiResponse({ status: 503, description: 'USER_SERVICE_UNAVAILABLE' })
  create(
    @CurrentUser() admin: AuthUser,
    @Headers('authorization') authorization: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CreateAnnouncementDto,
  ): Promise<AnnouncementView> {
    return this.announcements.create(admin, authorization, dto, key);
  }

  /** Thu hồi: xóa khỏi hộp thông báo của mọi người */
  @Post(':announcementId/recall')
  @HttpCode(200)
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'ALREADY_RECALLED' })
  recall(
    @CurrentUser() admin: AuthUser,
    @Param('announcementId', ParseIdPipe) id: string,
  ): Promise<AnnouncementView> {
    return this.announcements.recall(admin, id);
  }
}
