import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, ParseIdPipe, Public, type AuthUser } from '@san/nest-common';
import {
  CatalogService,
  type ProductCard,
  type ProductDetail,
  type ProductSearchPage,
  type PublicShop,
  type ShopListPage,
} from './catalog.service';
import { ProductFiltersQuery, ProductSearchQuery, ShopListQuery } from './dto/catalog.dto';
import type { ComparedListing } from './same-product';
import type { CategoryFilters } from './specs';

/** Xem hàng công khai: tìm, lọc, trang sản phẩm (SRC-01, CAT-04). Không cần đăng nhập. */
@ApiTags('Xem hàng')
@Public()
@Controller('products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** Tìm và lọc hàng đang bán (sản phẩm ACTIVE của shop ACTIVE) */
  @Get()
  search(@Query() q: ProductSearchQuery): Promise<ProductSearchPage> {
    return this.catalog.search(q);
  }

  /** Thương hiệu và thông số lọc được của một danh mục, kèm số sản phẩm (CAT-05, CAT-06) */
  @Get('filters')
  filters(@Query() q: ProductFiltersQuery): Promise<CategoryFilters> {
    return this.catalog.filters(q);
  }

  /** Chi tiết hàng đang bán: ảnh, danh mục, biến thể với giá và số còn bán được, thông tin shop */
  @Get(':productId')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có hoặc không còn bán' })
  product(
    @Param('productId', ParseIdPipe) productId: string,
    @CurrentUser() user?: AuthUser,
  ): Promise<ProductDetail> {
    return this.catalog.product(productId, user?.id);
  }

  /** Các shop cùng bán sản phẩm này để so giá (gồm cả sản phẩm đang xem); không có shop khác thì mảng rỗng */
  @Get(':productId/sellers')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có hoặc không còn bán' })
  sellers(
    @Param('productId', ParseIdPipe) productId: string,
  ): Promise<Array<ComparedListing<ProductCard>>> {
    return this.catalog.sellers(productId);
  }
}

/**
 * Trang shop công khai (CAT-04). Đăng ký sau ShopsModule (app.module.ts) để `GET /shops/me`
 * vẫn vào đúng ShopsController.
 */
@ApiTags('Xem hàng')
@Public()
@Controller('shops')
export class PublicShopsController {
  constructor(private readonly catalog: CatalogService) {}

  /**
   * Shop đang bán, bán chạy trước; `q`: shop khớp tên hoặc có sản phẩm khớp từ khóa. Lọc nơi bán, nhãn
   * "Chính hãng"; sắp xếp; kèm số đếm để lọc và tùy chọn vài sản phẩm bán chạy của mỗi shop
   */
  @Get()
  list(@Query() q: ShopListQuery): Promise<ShopListPage> {
    return this.catalog.shops(q);
  }

  /** Tên, logo, mô tả, tỉnh lấy hàng, số sản phẩm đang bán, ngày tham gia, trạng thái */
  @Get(':shopId')
  @ApiResponse({ status: 404, description: 'NOT_FOUND: shop không có hoặc chưa được duyệt' })
  shop(
    @Param('shopId', ParseIdPipe) shopId: string,
    @CurrentUser() user?: AuthUser,
  ): Promise<PublicShop> {
    return this.catalog.shop(shopId, user?.id);
  }
}
