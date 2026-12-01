import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import { CreateSectionDto, ReorderSectionsDto, UpdateSectionDto } from './dto/section.dto';
import type { SectionView } from './section-editor.service';
import { SectionsService, type PublicSection } from './sections.service';

/** Các khối đang hiện trên trang chủ (ADM-04). Không cần đăng nhập. */
@ApiTags('Trang chủ')
@Public()
@Controller('home-sections')
export class HomeSectionsController {
  constructor(private readonly sections: SectionsService) {}

  /** Theo thứ tự; khối tự chọn sản phẩm/shop kèm sẵn thẻ của thứ còn đang bán */
  @Get()
  list(): Promise<PublicSection[]> {
    return this.sections.home();
  }
}

/** Dựng trang chủ bằng khối (ADM-04): bộ quyền SYSTEM, mọi thay đổi ghi nhật ký */
@ApiTags('Admin › Trang chủ')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/home-sections')
export class AdminHomeSectionsController {
  constructor(private readonly sections: SectionsService) {}

  /** `customized: false` là đang dùng bố cục mặc định (các khối chưa có mã, chưa sửa được) */
  @Get()
  list(): Promise<{ customized: boolean; sections: SectionView[] }> {
    return this.sections.adminList();
  }

  /** Chép bố cục mặc định thành dữ liệu để sửa */
  @Post('customize')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'ALREADY_CUSTOMIZED' })
  customize(@CurrentUser() admin: AuthUser): Promise<void> {
    return this.sections.customize(admin);
  }

  /** Bỏ mọi tùy chỉnh, về bố cục mặc định */
  @Post('reset')
  @HttpCode(204)
  reset(@CurrentUser() admin: AuthUser): Promise<void> {
    return this.sections.reset(admin);
  }

  /** Xếp lại thứ tự */
  @Put('order')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'SECTIONS_CHANGED, NOT_CUSTOMIZED' })
  reorder(@CurrentUser() admin: AuthUser, @Body() dto: ReorderSectionsDto): Promise<void> {
    return this.sections.reorder(admin, dto.ids);
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 400, description: 'INVALID_BANNER_IMAGE: ảnh không tải từ sàn' })
  @ApiResponse({ status: 409, description: 'SECTION_EXISTS, TOO_MANY_SECTIONS, NOT_CUSTOMIZED' })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreateSectionDto): Promise<SectionView> {
    return this.sections.create(admin, dto);
  }

  @Patch(':sectionId')
  @ApiResponse({ status: 400, description: 'INVALID_BANNER_IMAGE: ảnh không tải từ sàn' })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('sectionId', ParseIdPipe) id: string,
    @Body() dto: UpdateSectionDto,
  ): Promise<SectionView> {
    return this.sections.update(admin, id, dto);
  }

  @Delete(':sectionId')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'LAST_SECTION: còn một khối duy nhất' })
  remove(
    @CurrentUser() admin: AuthUser,
    @Param('sectionId', ParseIdPipe) id: string,
  ): Promise<void> {
    return this.sections.remove(admin, id);
  }
}
