import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AppError,
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import type { Page } from '@san/shared';
import {
  CancelFlashHoursQuery,
  FlashSaleListQuery,
  FlashSlotQuery,
  ModerateFlashItemDto,
  RegisterFlashSaleDto,
  SetFlashHoursDto,
} from './dto/flash-sale.dto';
import { FlashHoursService, type FlashHoursView } from './flash-hours.service';
import { FlashMonitorService, type FlashMonitorView } from './flash-monitor.service';
import {
  FlashSalesService,
  type AdminFlashProduct,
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

/** Admin: khung giờ Flash Sale (FLS-04, SYSTEM) và gỡ hàng khỏi khung (FLS-05, MODERATION) */
@ApiTags('Admin: Flash Sale')
@ApiBearerAuth()
@RequirePermissions('SYSTEM', 'MODERATION')
@Controller('admin/flash-sales')
export class AdminFlashSalesController {
  constructor(
    private readonly flash: FlashSalesService,
    private readonly hours: FlashHoursService,
    private readonly monitor: FlashMonitorService,
  ) {}

  /** Phòng theo dõi (tài liệu 20): suất, đã bán, đơn giá Flash còn hiệu lực, kiểm "không bán vượt số suất"; trống = khung đang chạy */
  @Get('monitor')
  monitorView(@Query() q: FlashSlotQuery): Promise<FlashMonitorView> {
    return this.monitor.view(q.startAt);
  }

  /** Giờ đang dùng, lần đổi đang chờ, giờ mặc định */
  @Get('hours')
  view(): Promise<FlashHoursView> {
    return this.hours.view();
  }

  /** Đặt khung giờ mới từ một ngày. Có hàng ở khung bị bỏ mà chưa `force` → 409 kèm số sản phẩm, số shop */
  @Put('hours')
  @RequirePermissions('SYSTEM')
  @ApiResponse({
    status: 409,
    description: 'FLASH_SLOTS_IN_USE (details: slots, products, shops): gửi lại với force = true',
  })
  set(@CurrentUser() admin: AuthUser, @Body() dto: SetFlashHoursDto): Promise<FlashHoursView> {
    return this.hours.set(admin, dto);
  }

  /** Bỏ lần đổi khung giờ đang chờ */
  @Delete('hours/next')
  @RequirePermissions('SYSTEM')
  @ApiResponse({ status: 409, description: 'FLASH_SLOTS_IN_USE' })
  cancel(
    @CurrentUser() admin: AuthUser,
    @Query() q: CancelFlashHoursQuery,
  ): Promise<FlashHoursView> {
    return this.hours.cancelNext(admin, q.force ?? false);
  }

  /** Sản phẩm đăng ký trong một khung, kể cả sản phẩm đã gỡ */
  @Get()
  list(@Query() q: FlashSlotQuery): Promise<AdminFlashProduct[]> {
    return this.flash.adminList(slotRequired(q));
  }

  /** Gỡ một sản phẩm khỏi khung đang chạy hoặc sắp tới. Báo shop, ghi nhật ký */
  @Post('remove')
  @HttpCode(200)
  @RequirePermissions('MODERATION')
  @ApiResponse({ status: 403, description: 'SELF_MODERATION_FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND: sản phẩm không có trong khung' })
  @ApiResponse({ status: 409, description: 'ALREADY_REMOVED, FLASH_SALE_ENDED' })
  remove(
    @CurrentUser() admin: AuthUser,
    @Body() dto: ModerateFlashItemDto,
  ): Promise<AdminFlashProduct[]> {
    return this.flash.moderate(admin, 'REMOVE', dto);
  }

  /** Trả sản phẩm đã gỡ về khung chưa kết thúc */
  @Post('restore')
  @HttpCode(200)
  @RequirePermissions('MODERATION')
  @ApiResponse({ status: 409, description: 'NOT_REMOVED, FLASH_SALE_ENDED' })
  restore(
    @CurrentUser() admin: AuthUser,
    @Body() dto: ModerateFlashItemDto,
  ): Promise<AdminFlashProduct[]> {
    return this.flash.moderate(admin, 'RESTORE', dto);
  }
}
