import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminBannersController, BannersController } from './banners.controller';
import { BannersService } from './banners.service';

/** Banner trang chủ do admin đổi (ADM-03) */
@Module({
  imports: [UploadsModule],
  controllers: [BannersController, AdminBannersController],
  providers: [BannersService],
})
export class BannersModule {}
