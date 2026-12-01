import { Module } from '@nestjs/common';
import {
  AdminVouchersController,
  MyVouchersController,
  SellerVouchersController,
  PlatformVouchersController,
  ShopVouchersController,
} from './vouchers.controller';
import { VoucherWalletService } from './voucher-wallet.service';
import { VouchersService } from './vouchers.service';

/** Voucher shop, voucher sàn, danh sách công khai (VCH-01) và kho voucher của người mua (VCH-05) */
@Module({
  // Seller (shops/me/vouchers) đăng ký trước shops/:shopId/vouchers để "me" không bị coi là mã shop
  controllers: [
    SellerVouchersController,
    AdminVouchersController,
    PlatformVouchersController,
    ShopVouchersController,
    MyVouchersController,
  ],
  providers: [VouchersService, VoucherWalletService],
  exports: [VouchersService],
})
export class VouchersModule {}
