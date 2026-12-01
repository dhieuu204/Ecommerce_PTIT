import { Body, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, ParseIdPipe, RequirePermissions, type AuthUser } from '@san/nest-common';
import { ModerationDto } from '../shop-moderation/dto/shop-moderation.dto';
import { ReviewModerationService, type ReviewDecisions } from './review-moderation.service';

/** Gỡ / khôi phục đánh giá (MOD-03). Chỉ admin có bộ quyền MODERATION */
@ApiTags('Admin: kiểm duyệt đánh giá')
@ApiBearerAuth()
@RequirePermissions('MODERATION')
@Controller('admin/reviews')
export class ReviewModerationController {
  constructor(private readonly moderation: ReviewModerationService) {}

  /** Lịch sử gỡ/khôi phục (mới nhất trước) và trạng thái hiện tại */
  @Get(':reviewId/decisions')
  decisions(@Param('reviewId', ParseIdPipe) reviewId: string): Promise<ReviewDecisions> {
    return this.moderation.decisions(reviewId);
  }

  /** Gỡ đánh giá: không hiện, không tính sao. Phát review_moderation.decided, ghi nhật ký */
  @Post(':reviewId/remove')
  @HttpCode(200)
  @ApiResponse({ status: 403, description: 'SELF_MODERATION_FORBIDDEN: chủ shop hoặc người viết' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có đánh giá này' })
  @ApiResponse({ status: 409, description: 'ALREADY_REMOVED' })
  @ApiResponse({ status: 503, description: 'MARKETPLACE_SERVICE_UNAVAILABLE' })
  remove(
    @CurrentUser() admin: AuthUser,
    @Headers('authorization') authorization: string,
    @Param('reviewId', ParseIdPipe) reviewId: string,
    @Body() dto: ModerationDto,
  ): Promise<ReviewDecisions> {
    return this.moderation.decide(admin, authorization, reviewId, 'REMOVE', dto.reason);
  }

  /** Khôi phục đánh giá đã gỡ. Phát review_moderation.decided, ghi nhật ký */
  @Post(':reviewId/restore')
  @HttpCode(200)
  @ApiResponse({ status: 403, description: 'SELF_MODERATION_FORBIDDEN: chủ shop hoặc người viết' })
  @ApiResponse({ status: 409, description: 'NOT_REMOVED' })
  restore(
    @CurrentUser() admin: AuthUser,
    @Headers('authorization') authorization: string,
    @Param('reviewId', ParseIdPipe) reviewId: string,
    @Body() dto: ModerationDto,
  ): Promise<ReviewDecisions> {
    return this.moderation.decide(admin, authorization, reviewId, 'RESTORE', dto.reason);
  }
}
