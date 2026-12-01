import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminHomeSectionsController, HomeSectionsController } from './sections.controller';
import { SectionEditor } from './section-editor.service';
import { SectionsService } from './sections.service';

/** Trang chủ dạng khối do admin dựng (ADM-04) */
@Module({
  imports: [CatalogModule, UploadsModule],
  controllers: [HomeSectionsController, AdminHomeSectionsController],
  providers: [SectionsService, SectionEditor],
  // Trang shop dạng khối dùng chung phần thêm, sửa, xếp khối (SHP-08)
  exports: [SectionEditor],
})
export class SectionsModule {}
