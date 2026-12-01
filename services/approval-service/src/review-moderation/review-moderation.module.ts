import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ReviewModerationController } from './review-moderation.controller';
import { ReviewModerationService } from './review-moderation.service';

/** Gỡ / khôi phục đánh giá (MOD-03): lưu quyết định, marketplace tự áp dụng */
@Module({
  imports: [ClientsModule],
  controllers: [ReviewModerationController],
  providers: [ReviewModerationService],
})
export class ReviewModerationModule {}
