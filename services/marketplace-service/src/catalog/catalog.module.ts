import { Module } from '@nestjs/common';
import { CatalogController, PublicShopsController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { SearchEngine } from './search/search-engine.service';

/** Xem hàng công khai: tìm kiếm, trang sản phẩm, trang shop (SRC-01, CAT-04) */
@Module({
  controllers: [CatalogController, PublicShopsController],
  providers: [CatalogService, SearchEngine],
  // Trợ lý AI tìm và xem sản phẩm qua đúng các hàm của trang công khai (AI-01)
  exports: [CatalogService],
})
export class CatalogModule {}
