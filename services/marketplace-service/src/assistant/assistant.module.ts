import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CategoriesModule } from '../categories/categories.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { SiteModule } from '../site/site.module';
import { VouchersModule } from '../vouchers/vouchers.module';
import { AdminAssistantController, AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AssistantTools } from './assistant.tools';
import { GeminiProvider } from './llm/gemini.provider';
import { LlmProvider } from './llm/llm.types';

/**
 * Trợ lý AI tư vấn mua hàng (AI-01..05). Mô hình: Gemini (LlmProvider); test thay bằng FakeLlmProvider.
 * OrdersService lấy từ OrdersModule (Global).
 */
@Module({
  imports: [CatalogModule, CategoriesModule, ReviewsModule, VouchersModule, SiteModule],
  controllers: [AssistantController, AdminAssistantController],
  providers: [AssistantService, AssistantTools, { provide: LlmProvider, useClass: GeminiProvider }],
})
export class AssistantModule {}
