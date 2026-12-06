import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, ParseIdPipe, type AuthUser } from '@san/nest-common';
import type { Page } from '@san/shared';
import {
  NotificationAreaQuery,
  NotificationsQuery,
  NotificationView,
  UnreadCountView,
} from './dto/notifications.dto';
import { NotificationInbox } from './notification-inbox.service';

/** Thông báo trong app của người đang đăng nhập (MSG-02) */
@ApiTags('Thông báo')
@ApiBearerAuth()
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly inbox: NotificationInbox) {}

  /** Thông báo của tôi, mới nhất trước; `unread=true` chỉ lấy chưa đọc; `area` chỉ lấy của một khu (tài liệu 28) */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() q: NotificationsQuery,
  ): Promise<Page<NotificationView>> {
    return this.inbox.list(user.id, q);
  }

  /** Số thông báo chưa đọc (chuông trên header); `area` chỉ đếm của một khu */
  @Get('unread-count')
  async unreadCount(
    @CurrentUser() user: AuthUser,
    @Query() q: NotificationAreaQuery,
  ): Promise<UnreadCountView> {
    return { count: await this.inbox.unreadCount(user.id, q.area) };
  }

  /** Đánh dấu đọc hết (`area`: chỉ của một khu), trả `{ count: 0 }` */
  @Post('read-all')
  @HttpCode(200)
  async readAll(
    @CurrentUser() user: AuthUser,
    @Query() q: NotificationAreaQuery,
  ): Promise<UnreadCountView> {
    await this.inbox.readAll(user.id, q.area);
    return { count: 0 };
  }

  /** Đánh dấu một thông báo đã đọc; trả số chưa đọc còn lại của khu chứa thông báo đó */
  @Post(':notificationId/read')
  @HttpCode(200)
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có hoặc của người khác' })
  async read(
    @CurrentUser() user: AuthUser,
    @Param('notificationId', ParseIdPipe) id: string,
  ): Promise<UnreadCountView> {
    return { count: await this.inbox.read(user.id, id) };
  }
}
