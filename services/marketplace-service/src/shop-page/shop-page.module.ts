import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SectionsModule } from '../sections/sections.module';
import { UploadsModule } from '../uploads/uploads.module';
import { ShopGroupsModule } from './shop-groups.module';
import {
  PublicShopSectionsController,
  SellerGroupsController,
  SellerSectionsController,
} from './shop-page.controller';
import { ShopSectionsService } from './shop-sections.service';

/** Trang shop dạng khối và nhóm hàng riêng (SHP-08) */
@Module({
  imports: [CatalogModule, SectionsModule, ShopGroupsModule, UploadsModule],
  controllers: [SellerGroupsController, SellerSectionsController, PublicShopSectionsController],
  providers: [ShopSectionsService],
})
export class ShopPageModule {}
