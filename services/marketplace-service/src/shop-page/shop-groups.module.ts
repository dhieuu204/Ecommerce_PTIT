import { Module } from '@nestjs/common';
import { ShopGroupsService } from './shop-groups.service';

/** Nhóm hàng của shop: module riêng vì trang shop công khai (CatalogModule) cũng đọc */
@Module({
  providers: [ShopGroupsService],
  exports: [ShopGroupsService],
})
export class ShopGroupsModule {}
