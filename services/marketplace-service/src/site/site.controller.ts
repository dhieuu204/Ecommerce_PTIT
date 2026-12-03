import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentUser, Public, RequirePermissions, type AuthUser } from '@san/nest-common';
import { AssistantDto, BrandDto, ContactDto, FooterDto, ThemeDto } from './dto/site.dto';
import { SITE_KEYS, type SiteContents, type SiteKey } from './site-defaults';
import { SiteService } from './site.service';

/** Tên sàn, logo, liên hệ, chân trang, màu chủ đạo (ADM-06). Không cần đăng nhập. */
@ApiTags('Thông tin sàn')
@Public()
@Controller('site')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Get()
  get(): Promise<SiteContents> {
    return this.site.get();
  }
}

/** Sửa thông tin sàn (ADM-06): bộ quyền SYSTEM, mọi thay đổi ghi nhật ký */
@ApiTags('Admin › Thông tin sàn')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/site')
export class AdminSiteController {
  constructor(private readonly site: SiteService) {}

  /** Các mục đã đặt khác mặc định */
  @Get('customized')
  customized(): Promise<SiteKey[]> {
    return this.site.customizedKeys();
  }

  @Put('brand')
  @ApiResponse({ status: 400, description: 'INVALID_BANNER_IMAGE: logo không tải từ sàn' })
  brand(@CurrentUser() admin: AuthUser, @Body() dto: BrandDto): Promise<SiteContents> {
    return this.site.set(admin, 'brand', dto);
  }

  @Put('contact')
  contact(@CurrentUser() admin: AuthUser, @Body() dto: ContactDto): Promise<SiteContents> {
    return this.site.set(admin, 'contact', dto);
  }

  @Put('footer')
  footer(@CurrentUser() admin: AuthUser, @Body() dto: FooterDto): Promise<SiteContents> {
    return this.site.set(admin, 'footer', dto);
  }

  /** Màu quá nhạt (chữ trắng khó đọc) → 400 */
  @Put('theme')
  theme(@CurrentUser() admin: AuthUser, @Body() dto: ThemeDto): Promise<SiteContents> {
    return this.site.set(admin, 'theme', dto);
  }

  /** Tên trợ lý AI và câu hỏi gợi ý */
  @Put('assistant')
  assistant(@CurrentUser() admin: AuthUser, @Body() dto: AssistantDto): Promise<SiteContents> {
    return this.site.set(admin, 'assistant', dto);
  }

  /** Về mặc định một mục: brand, contact, footer, theme, assistant */
  @Delete(':key')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có mục này' })
  reset(@CurrentUser() admin: AuthUser, @Param('key') key: string): Promise<SiteContents> {
    if (!SITE_KEYS.includes(key as SiteKey)) {
      throw new AppError(404, 'NOT_FOUND', 'Không có mục này.');
    }
    return this.site.reset(admin, key as SiteKey);
  }
}
