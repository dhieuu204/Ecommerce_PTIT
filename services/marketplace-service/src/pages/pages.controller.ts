import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import { CreatePageDto, UpdatePageDto } from './dto/page.dto';
import { PagesService, type AdminPage, type PageContent, type PageLink } from './pages.service';

/** Trang nội dung công khai (ADM-05). Không cần đăng nhập. */
@ApiTags('Trang nội dung')
@Public()
@Controller('pages')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  /** Tiêu đề và đường dẫn các trang đang hiện */
  @Get()
  list(): Promise<PageLink[]> {
    return this.pages.list();
  }

  @Get(':slug')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có hoặc đang ẩn' })
  get(@Param('slug') slug: string): Promise<PageContent> {
    return this.pages.get(slug);
  }
}

/** Soạn trang nội dung (ADM-05): bộ quyền SYSTEM, mọi thay đổi ghi nhật ký */
@ApiTags('Admin › Trang nội dung')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/pages')
export class AdminPagesController {
  constructor(private readonly pages: PagesService) {}

  /** Mọi trang, cả trang đang ẩn */
  @Get()
  list(): Promise<AdminPage[]> {
    return this.pages.adminList();
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 409, description: 'SLUG_TAKEN' })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreatePageDto): Promise<AdminPage> {
    return this.pages.create(admin, dto);
  }

  @Patch(':pageId')
  @ApiResponse({
    status: 409,
    description: 'SLUG_TAKEN; PAGE_REQUIRED: trang form đăng ký, mở shop đang dẫn tới',
  })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('pageId', ParseIdPipe) id: string,
    @Body() dto: UpdatePageDto,
  ): Promise<AdminPage> {
    return this.pages.update(admin, id, dto);
  }

  @Delete(':pageId')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'PAGE_REQUIRED' })
  remove(@CurrentUser() admin: AuthUser, @Param('pageId', ParseIdPipe) id: string): Promise<void> {
    return this.pages.remove(admin, id);
  }
}
