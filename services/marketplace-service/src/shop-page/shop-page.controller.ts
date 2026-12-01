import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, ParseIdPipe, Public, type AuthUser } from '@san/nest-common';
import {
  CreateSectionDto,
  ReorderSectionsDto,
  UpdateSectionDto,
} from '../sections/dto/section.dto';
import type { SectionView } from '../sections/section-editor.service';
import type { PublicSection } from '../sections/sections.service';
import { CreateGroupDto, ReorderGroupsDto, UpdateGroupDto } from './dto/shop-page.dto';
import { ShopGroupsService, type SellerGroup } from './shop-groups.service';
import { ShopSectionsService } from './shop-sections.service';

/** Nhóm hàng riêng của shop (SHP-08) */
@ApiTags('Kênh người bán › Trang shop')
@ApiBearerAuth()
@Controller('shops/me/groups')
export class SellerGroupsController {
  constructor(private readonly groups: ShopGroupsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<SellerGroup[]> {
    return this.groups.list(user);
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 409, description: 'GROUP_EXISTS, TOO_MANY_GROUPS' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateGroupDto): Promise<SellerGroup> {
    return this.groups.create(user, dto);
  }

  @Put('order')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'GROUPS_CHANGED' })
  reorder(@CurrentUser() user: AuthUser, @Body() dto: ReorderGroupsDto): Promise<void> {
    return this.groups.reorder(user, dto.ids);
  }

  @Patch(':groupId')
  @ApiResponse({ status: 409, description: 'GROUP_EXISTS' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('groupId', ParseIdPipe) id: string,
    @Body() dto: UpdateGroupDto,
  ): Promise<SellerGroup> {
    return this.groups.update(user, id, dto);
  }

  @Delete(':groupId')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('groupId', ParseIdPipe) id: string): Promise<void> {
    return this.groups.remove(user, id);
  }
}

/** Dựng trang shop bằng khối (SHP-08) */
@ApiTags('Kênh người bán › Trang shop')
@ApiBearerAuth()
@Controller('shops/me/sections')
export class SellerSectionsController {
  constructor(private readonly sections: ShopSectionsService) {}

  /** `customized: false` là đang dùng bố cục mặc định (các khối chưa có mã, chưa sửa được) */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<{ customized: boolean; sections: SectionView[] }> {
    return this.sections.list(user);
  }

  @Post('customize')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'ALREADY_CUSTOMIZED' })
  customize(@CurrentUser() user: AuthUser): Promise<void> {
    return this.sections.customize(user);
  }

  @Post('reset')
  @HttpCode(204)
  reset(@CurrentUser() user: AuthUser): Promise<void> {
    return this.sections.reset(user);
  }

  @Put('order')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'SECTIONS_CHANGED, NOT_CUSTOMIZED' })
  reorder(@CurrentUser() user: AuthUser, @Body() dto: ReorderSectionsDto): Promise<void> {
    return this.sections.reorder(user, dto.ids);
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 400, description: 'INVALID_SECTION_TYPE, INVALID_BANNER_IMAGE' })
  @ApiResponse({ status: 409, description: 'SECTION_EXISTS, TOO_MANY_SECTIONS, NOT_CUSTOMIZED' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateSectionDto): Promise<SectionView> {
    return this.sections.create(user, dto);
  }

  @Patch(':sectionId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('sectionId', ParseIdPipe) id: string,
    @Body() dto: UpdateSectionDto,
  ): Promise<SectionView> {
    return this.sections.update(user, id, dto);
  }

  @Delete(':sectionId')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'LAST_SECTION: còn một khối duy nhất' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('sectionId', ParseIdPipe) id: string,
  ): Promise<void> {
    return this.sections.remove(user, id);
  }
}

/** Các khối đang hiện ở trang shop (SHP-08). Không cần đăng nhập. */
@ApiTags('Xem hàng')
@Public()
@Controller('shops')
export class PublicShopSectionsController {
  constructor(private readonly sections: ShopSectionsService) {}

  @Get(':shopId/sections')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: shop không có hoặc chưa được duyệt' })
  list(@Param('shopId', ParseIdPipe) shopId: string): Promise<PublicSection[]> {
    return this.sections.publicList(shopId);
  }
}
