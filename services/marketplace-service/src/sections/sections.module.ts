import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminHomeSectionsController, HomeSectionsController } from './sections.controller';
import { SectionsService } from './sections.service';

/** Trang chủ dạng khối do admin dựng (ADM-04) */
@Module({
  imports: [CatalogModule, UploadsModule],
  controllers: [HomeSectionsController, AdminHomeSectionsController],
  providers: [SectionsService],
})
export class SectionsModule {}
