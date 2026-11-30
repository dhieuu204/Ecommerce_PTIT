import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import { BannersService, type AdminBannerView, type BannerView } from './banners.service';
import { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto';

/** Banner trang chủ (ADM-03). Không cần đăng nhập. */
@ApiTags('Banner')
@Public()
@Controller('banners')
export class BannersController {
  constructor(private readonly banners: BannersService) {}

  /** Banner đang hiện: tối đa 8 banner trượt, 2 ô nhỏ, 1 ảnh ô laptop, theo thứ tự */
  @Get()
  list(): Promise<BannerView[]> {
    return this.banners.list();
  }
}

/** Quản lý banner trang chủ (ADM-03): bộ quyền SYSTEM, mọi thay đổi ghi nhật ký */
@ApiTags('Admin › Banner')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/banners')
export class AdminBannersController {
  constructor(private readonly banners: BannersService) {}

  /** Mọi banner, cả banner đang ẩn */
  @Get()
  list(): Promise<AdminBannerView[]> {
    return this.banners.adminList();
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 400, description: 'INVALID_BANNER_IMAGE: ảnh không tải từ trang này' })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreateBannerDto): Promise<AdminBannerView> {
    return this.banners.create(admin, dto);
  }

  /** Sửa vị trí, ảnh, mô tả, đường dẫn, thứ tự, ẩn/hiện */
  @Patch(':bannerId')
  @ApiResponse({ status: 400, description: 'INVALID_BANNER_IMAGE: ảnh không tải từ trang này' })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('bannerId', ParseIdPipe) id: string,
    @Body() dto: UpdateBannerDto,
  ): Promise<AdminBannerView> {
    return this.banners.update(admin, id, dto);
  }

  @Delete(':bannerId')
  @HttpCode(204)
  remove(
    @CurrentUser() admin: AuthUser,
    @Param('bannerId', ParseIdPipe) id: string,
  ): Promise<void> {
    return this.banners.remove(admin, id);
  }
}
