import { Module } from '@nestjs/common';
import { AddressController } from '../addresses/address.controller';
import { AddressService } from '../addresses/address.service';
import { LocationsClient } from '../addresses/locations.client';
import { AuthModule } from '../auth/auth.module';
import { EmailChangeService } from './email-change.service';
import { MeController } from './me.controller';
import { MeService } from './me.service';

/** Hồ sơ của tôi, ảnh đại diện, đổi mật khẩu, đổi email, sổ địa chỉ (ACC-03, ACC-04, ACC-06, ACC-07) */
@Module({
  imports: [AuthModule],
  controllers: [MeController, AddressController],
  providers: [MeService, EmailChangeService, AddressService, LocationsClient],
})
export class MeModule {}
