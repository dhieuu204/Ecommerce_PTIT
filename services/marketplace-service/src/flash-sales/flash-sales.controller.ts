import { Body, Controller, Delete, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentUser, ParseIdPipe, Public, type AuthUser } from '@san/nest-common';
import type { Page } from '@san/shared';
import { FlashSaleListQuery, FlashSlotQuery, RegisterFlashSaleDto } from './dto/flash-sale.dto';
import {
  FlashSalesService,
  type FlashSaleCard,
  type FlashSlotView,
  type SellerFlashOverview,
  type SellerFlashProduct,
} from './flash-sales.service';

/** Khu Flash Sale công khai (FLS-03) */
@ApiTags('Flash Sale')
@Public()
@Controller('flash-sales')
export class FlashSalesController {
  constructor(private readonly flash: FlashSalesService) {}

  /** Khung đang chạy và các khung sắp tới, kèm số sản phẩm mỗi khung */
  @Get('slots')
  slots(): Promise<FlashSlotView[]> {
    return this.flash.slots();
  }

  /** Sản phẩm của một khung (mặc định khung đang chạy), giảm nhiều trước, hết suất xếp cuối */
  @Get()
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR: giờ bắt đầu không phải một khung' })
  list(@Query() q: FlashSaleListQuery): Promise<Page<FlashSaleCard>> {
    return this.flash.list(q);
  }
}

const slotRequired = (q: FlashSlotQuery): string => {
  if (!q.startAt) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
      fields: { startAt: 'Vui lòng chọn khung giờ.' },
    });
  }
  return q.startAt;
};

/** Flash Sale của shop mình (FLS-01) */
@ApiTags('Flash Sale')
@ApiBearerAuth()
@ApiResponse({ status: 409, description: 'SHOP_NOT_ACTIVE: chưa có shop được duyệt' })
@Controller('shops/me/flash-sales')
export class SellerFlashSalesController {
  constructor(private readonly flash: FlashSalesService) {}

  /** Luật đang áp dụng và các khung: đang chạy (đã khóa) và sắp tới, kèm số sản phẩm shop đã đăng ký */
  @Get('slots')
  slots(@CurrentUser() user: AuthUser): Promise<SellerFlashOverview> {
    return this.flash.sellerSlots(user);
  }

  /** Sản phẩm shop đã đăng ký trong một khung */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: FlashSlotQuery): Promise<SellerFlashProduct[]> {
    return this.flash.sellerList(user, slotRequired(q));
  }

  /**
   * Đăng ký hoặc sửa một sản phẩm trong một khung chưa bắt đầu. Trả lại danh sách sản phẩm của shop trong
   * khung đó
   */
  @Put()
  @ApiResponse({
    status: 400,
    description: 'VALIDATION_ERROR: giá Flash chưa đủ thấp, số suất vượt tồn, khung không hợp lệ',
  })
  @ApiResponse({ status: 404, description: 'NOT_FOUND: sản phẩm không phải của shop' })
  @ApiResponse({ status: 409, description: 'FLASH_SALE_STARTED: khung đã bắt đầu' })
  register(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterFlashSaleDto,
  ): Promise<SellerFlashProduct[]> {
    return this.flash.register(user, dto);
  }

  /** Bỏ cả sản phẩm khỏi một khung chưa bắt đầu */
  @Delete(':productId')
  @ApiResponse({ status: 409, description: 'FLASH_SALE_STARTED: khung đã bắt đầu' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseIdPipe) productId: string,
    @Query() q: FlashSlotQuery,
  ): Promise<SellerFlashProduct[]> {
    return this.flash.remove(user, productId, slotRequired(q));
  }
}
