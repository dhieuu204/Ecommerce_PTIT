import { Module } from '@nestjs/common';
import { BuyerProfileEvents } from './buyer-profiles';

/** Bản sao tên và ảnh đại diện người dùng để hiện trong đánh giá và chat (ACC-06) */
@Module({
  providers: [BuyerProfileEvents],
})
export class BuyerProfilesModule {}
