import { Module } from '@nestjs/common';
import { FlashSalesController, SellerFlashSalesController } from './flash-sales.controller';
import { FlashSalesService } from './flash-sales.service';

/** Flash Sale theo khung giờ cố định (FLS-01..03, docs/phan-tich/16) */
@Module({
  controllers: [FlashSalesController, SellerFlashSalesController],
  providers: [FlashSalesService],
  exports: [FlashSalesService],
})
export class FlashSalesModule {}
