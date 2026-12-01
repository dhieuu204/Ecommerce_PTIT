import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ShopModerationModule } from '../shop-moderation/shop-moderation.module';
import { AdminReportsController, ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** Báo cáo vi phạm của người mua, gỡ/khôi phục sản phẩm (MOD-01): lưu báo cáo và quyết định */
@Module({
  imports: [ShopModerationModule, ClientsModule],
  controllers: [ReportsController, AdminReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
