import { Global, Module } from '@nestjs/common';
import { AdminReasonsController, ReasonsController } from './reasons.controller';
import { ReasonsService } from './reasons.service';

/** Danh sách lý do admin sửa được (ADM-07). Global: trả hàng kiểm lý do người mua chọn */
@Global()
@Module({
  controllers: [ReasonsController, AdminReasonsController],
  providers: [ReasonsService],
  exports: [ReasonsService],
})
export class ReasonsModule {}
