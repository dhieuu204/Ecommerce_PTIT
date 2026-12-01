import { Module } from '@nestjs/common';
import { BrandsModule } from '../brands/brands.module';
import { ShopGroupsModule } from '../shop-page/shop-groups.module';
import { CatalogSetup } from './catalog-setup.service';
import { CatalogController, PublicShopsController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { SearchEngine } from './search/search-engine.service';

/** Xem hàng công khai: tìm kiếm, trang sản phẩm, trang shop (SRC-01, CAT-04) */
@Module({
  imports: [BrandsModule, ShopGroupsModule],
  controllers: [CatalogController, PublicShopsController],
  providers: [CatalogService, SearchEngine, CatalogSetup],
  // Trợ lý AI tìm và xem sản phẩm qua đúng các hàm của trang công khai (AI-01)
  exports: [CatalogService],
})
export class CatalogModule {}
