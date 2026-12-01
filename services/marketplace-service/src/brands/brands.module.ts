import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import {
  AdminBrandsController,
  BrandsController,
  SellerBrandsController,
} from './brands.controller';
import { BrandsService } from './brands.service';

/** Thương hiệu (CAT-05) */
@Module({
  imports: [UploadsModule],
  controllers: [BrandsController, SellerBrandsController, AdminBrandsController],
  providers: [BrandsService],
  // Bộ tìm kiếm đọc danh sách hãng và từ khóa
  exports: [BrandsService],
})
export class BrandsModule {}
