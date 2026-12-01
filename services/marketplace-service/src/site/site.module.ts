import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminSiteController, SiteController } from './site.controller';
import { SiteService } from './site.service';

/** Thông tin sàn do admin đặt (ADM-06) */
@Module({
  imports: [UploadsModule],
  controllers: [SiteController, AdminSiteController],
  providers: [SiteService],
  exports: [SiteService],
})
export class SiteModule {}
