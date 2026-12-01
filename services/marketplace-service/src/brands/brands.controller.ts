import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import type { Page } from '@san/shared';
import { BrandsService, type AdminBrand, type BrandRef, type SellerBrand } from './brands.service';
import {
  AdminBrandQuery,
  CreateBrandDto,
  DecideBrandDto,
  ProposeBrandDto,
  UpdateBrandDto,
} from './dto/brand.dto';

/** Thương hiệu đang dùng (CAT-05). Không cần đăng nhập. */
@ApiTags('Thương hiệu')
@Public()
@Controller('brands')
export class BrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  list(): Promise<BrandRef[]> {
    return this.brands.publicList();
  }
}

/** Seller chọn và đề xuất thương hiệu (CAT-05) */
@ApiTags('Kênh người bán › Thương hiệu')
@ApiBearerAuth()
@Controller('shops/me/brands')
export class SellerBrandsController {
  constructor(private readonly brands: BrandsService) {}

  /** Hãng đang dùng và các đề xuất của shop còn chờ duyệt */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<SellerBrand[]> {
    return this.brands.sellerList(user);
  }

  /** Đề xuất hãng mới; gắn được cho hàng của mình ngay, hiện ra sàn khi được duyệt */
  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 409, description: 'BRAND_EXISTS, BRAND_PENDING, BRAND_HIDDEN' })
  propose(@CurrentUser() user: AuthUser, @Body() dto: ProposeBrandDto): Promise<SellerBrand> {
    return this.brands.propose(user, dto);
  }
}

/** Quản lý thương hiệu (CAT-05): bộ quyền MODERATION, mọi thay đổi ghi nhật ký */
@ApiTags('Admin › Thương hiệu')
@ApiBearerAuth()
@RequirePermissions('MODERATION')
@Controller('admin/brands')
export class AdminBrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  list(@Query() q: AdminBrandQuery): Promise<Page<AdminBrand>> {
    return this.brands.adminList(q);
  }

  @Post()
  @HttpCode(201)
  @ApiResponse({ status: 409, description: 'BRAND_EXISTS' })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreateBrandDto): Promise<AdminBrand> {
    return this.brands.create(admin, dto);
  }

  @Patch(':brandId')
  @ApiResponse({ status: 409, description: 'BRAND_EXISTS; BRAND_PENDING: đề xuất chưa quyết định' })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('brandId', ParseIdPipe) id: string,
    @Body() dto: UpdateBrandDto,
  ): Promise<AdminBrand> {
    return this.brands.update(admin, id, dto);
  }

  /** Duyệt hoặc từ chối đề xuất của shop (từ chối phải có lý do) */
  @Post(':brandId/decision')
  @HttpCode(200)
  @ApiResponse({ status: 409, description: 'BRAND_DECIDED: đã có quyết định' })
  decide(
    @CurrentUser() admin: AuthUser,
    @Param('brandId', ParseIdPipe) id: string,
    @Body() dto: DecideBrandDto,
  ): Promise<AdminBrand> {
    return this.brands.decide(admin, id, dto);
  }

  @Delete(':brandId')
  @HttpCode(204)
  @ApiResponse({ status: 409, description: 'BRAND_IN_USE: đang có sản phẩm, hãy ẩn' })
  remove(@CurrentUser() admin: AuthUser, @Param('brandId', ParseIdPipe) id: string): Promise<void> {
    return this.brands.remove(admin, id);
  }
}
