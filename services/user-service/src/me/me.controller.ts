import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '@san/nest-common';
import {
  ChangePasswordDto,
  ConfirmEmailChangeDto,
  NotificationSettingsDto,
  StartEmailChangeDto,
  UpdateProfileDto,
} from './dto/me.dto';
import { EmailChangeService } from './email-change.service';
import { MeService, type NotificationSettings, type Profile } from './me.service';

@ApiTags('Hồ sơ của tôi')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly emailChange: EmailChangeService,
  ) {}

  /** Hồ sơ của người đang đăng nhập (ACC-04) */
  @Get()
  get(@CurrentUser() user: AuthUser): Promise<Profile> {
    return this.me.get(user.id);
  }

  /** Sửa họ tên, SĐT, ngày sinh, giới tính, ảnh đại diện (ACC-04, ACC-06). Đổi email dùng /me/email */
  @Patch()
  @ApiResponse({ status: 400, description: 'INVALID_AVATAR: ảnh không tải từ sàn' })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto): Promise<Profile> {
    return this.me.update(user.id, dto);
  }

  /** Đổi email: gửi mã tới email đang dùng và email mới; gửi lại cùng email mới là gửi lại mã (ACC-07) */
  @Post('email')
  @HttpCode(200)
  @ApiResponse({ status: 400, description: 'WRONG_PASSWORD' })
  @ApiResponse({ status: 409, description: 'EMAIL_TAKEN: email đã có tài khoản' })
  @ApiResponse({ status: 429, description: 'RESEND_TOO_SOON (details.retryAfter), TOO_MANY_CODES' })
  @ApiResponse({ status: 503, description: 'MAIL_SEND_FAILED' })
  startEmailChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: StartEmailChangeDto,
  ): Promise<Profile> {
    return this.emailChange.start(user, dto);
  }

  /** Nhập hai mã: đổi email, đăng xuất các thiết bị khác. Web gọi /auth/refresh để vé mang email mới */
  @Post('email/confirm')
  @HttpCode(200)
  @ApiResponse({ status: 400, description: 'CODE_INVALID (details.fields: oldCode, newCode)' })
  @ApiResponse({ status: 409, description: 'NO_PENDING_EMAIL, EMAIL_TAKEN' })
  confirmEmailChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmEmailChangeDto,
  ): Promise<Profile> {
    return this.emailChange.confirm(user, dto);
  }

  /** Bỏ yêu cầu đổi email đang chờ */
  @Delete('email')
  cancelEmailChange(@CurrentUser() user: AuthUser): Promise<Profile> {
    return this.emailChange.cancel(user);
  }

  /** Nhóm email thông báo đang tắt (tài liệu 26) */
  @Get('notification-settings')
  notificationSettings(@CurrentUser() user: AuthUser): Promise<NotificationSettings> {
    return this.me.notificationSettings(user.id);
  }

  /** Tắt hoặc bật email theo nhóm: gửi đủ danh sách nhóm muốn tắt. Thư bảo mật luôn gửi */
  @Put('notification-settings')
  updateNotificationSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: NotificationSettingsDto,
  ): Promise<NotificationSettings> {
    return this.me.updateNotificationSettings(user.id, dto);
  }

  /** Đổi mật khẩu; đăng xuất các thiết bị khác (ACC-03) */
  @Post('password')
  @HttpCode(204)
  @ApiResponse({ status: 400, description: 'WRONG_PASSWORD: mật khẩu hiện tại không đúng' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto): Promise<void> {
    return this.me.changePassword(user, dto);
  }
}
