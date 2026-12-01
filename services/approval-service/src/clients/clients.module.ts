import { Module } from '@nestjs/common';
import { MarketplaceClient } from './marketplace.client';

/** Gọi REST của service khác, dùng chung một bản cho mọi module */
@Module({
  providers: [MarketplaceClient],
  exports: [MarketplaceClient],
})
export class ClientsModule {}
