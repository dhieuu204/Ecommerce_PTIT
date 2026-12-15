import { Module } from '@nestjs/common';
import { SanCommonModule, SettingsModule } from '@san/nest-common';
import { MARKET_SETTINGS } from './settings';
import { OrdersModule } from './orders/orders.module';
import { CoreModule } from './core.module';
import { HealthController } from './health/health.controller';
import { LocationsModule } from './locations/locations.module';
import { MarketAuditNames } from './audit-names';
import { PrismaService } from './prisma.service';
import { ShopPageModule } from './shop-page/shop-page.module';
import { ShopsModule } from './shops/shops.module';
import { UploadsModule } from './uploads/uploads.module';
import { CartModule } from './cart/cart.module';
import { ShopAdminModule } from './shop-admin/shop-admin.module';
import { VouchersModule } from './vouchers/vouchers.module';
import { CategoriesModule } from './categories/categories.module';
import { ProductsModule } from './products/products.module';
import { CatalogModule } from './catalog/catalog.module';
import { ReturnsModule } from './returns/returns.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReasonsModule } from './reasons/reasons.module';
import { ReportsModule } from './reports/reports.module';
import { ModerationModule } from './moderation/moderation.module';
import { ReviewsModule } from './reviews/reviews.module';
import { FollowsModule } from './follows/follows.module';
import { RealtimeModule } from './realtime/realtime.module';
import { ChatModule } from './chat/chat.module';
import { AffiliatesModule } from './affiliates/affiliates.module';
import { FlashSalesModule } from './flash-sales/flash-sales.module';
import { PublicConfigController } from './public-config/public-config.controller';
import { PagesModule } from './pages/pages.module';
import { SectionsModule } from './sections/sections.module';
import { SiteModule } from './site/site.module';
import { BannersModule } from './banners/banners.module';
import { BrandsModule } from './brands/brands.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { AssistantModule } from './assistant/assistant.module';
import { BuyerProfilesModule } from './buyer-profiles/buyer-profiles.module';

// Mỗi nhóm nghiệp vụ là một module riêng trong src/<ten-module>/ (xem CLAUDE.md, mục Quy ước code).
@Module({
  imports: [
    // Nền tảng chung: kiểm đăng nhập/quyền, dạng lỗi, sự kiện, PrismaService (packages/nest-common)
    SanCommonModule.forRoot({
      service: 'marketplace-service',
      prisma: PrismaService,
      rabbitmqUrl: process.env.RABBITMQ_URL,
      jwksUrl: process.env.JWKS_URL,
      databaseUrl: process.env.DATABASE_URL,
      auditTargetNamer: MarketAuditNames,
    }),
    // Cấu hình có phiên bản (bảng settings) + API /admin/settings (ADM-01)
    SettingsModule.forRoot(MARKET_SETTINGS),
    CoreModule,
    NotificationsModule,
    AnnouncementsModule,
    BuyerProfilesModule,
    ReasonsModule,
    RealtimeModule,
    ChatModule,
    LocationsModule,
    OrdersModule,
    ReturnsModule,
    ModerationModule,
    UploadsModule,
    ShopsModule,
    ShopAdminModule,
    CartModule,
    VouchersModule,
    // Flash Sale theo khung giờ (FLS-01..03)
    FlashSalesModule,
    // Trợ lý AI tư vấn mua hàng (AI-01..05)
    AssistantModule,
    CategoriesModule,
    // Thương hiệu (CAT-05)
    BrandsModule,
    // Banner trang chủ (ADM-03)
    BannersModule,
    // Trang chủ dạng khối, trang nội dung, thông tin sàn (ADM-04..06)
    SectionsModule,
    PagesModule,
    SiteModule,
    ProductsModule,
    ReportsModule,
    // Trang shop dạng khối, nhóm hàng (SHP-08): trước CatalogModule để /shops/me/groups vào đúng chỗ
    ShopPageModule,
    // Sau ShopsModule: GET /shops/{shopId} (công khai) không được che GET /shops/me
    CatalogModule,
    // P6: đánh giá (ENG-01, ENG-02), theo dõi shop và thả tim (ENG-03)
    ReviewsModule,
    FollowsModule,
    // P7: cộng tác viên bán hàng (AFF-01..06)
    AffiliatesModule,
  ],
  controllers: [HealthController, PublicConfigController],
})
export class AppModule {}
