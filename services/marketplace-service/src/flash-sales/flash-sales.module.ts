import { Module } from '@nestjs/common';
import { FlashHoursService } from './flash-hours.service';
import { FlashMonitorService } from './flash-monitor.service';
import {
  AdminFlashSalesController,
  FlashSalesController,
  SellerFlashSalesController,
} from './flash-sales.controller';
import { FlashSalesService } from './flash-sales.service';

/** Flash Sale theo khung giờ do admin đặt (FLS-01..05, docs/phan-tich/16) */
@Module({
  controllers: [FlashSalesController, SellerFlashSalesController, AdminFlashSalesController],
  providers: [FlashSalesService, FlashHoursService, FlashMonitorService],
  exports: [FlashSalesService],
})
export class FlashSalesModule {}
