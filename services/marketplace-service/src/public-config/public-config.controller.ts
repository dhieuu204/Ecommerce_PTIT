import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, SettingsService } from '@san/nest-common';
import { AppConfig } from '../config';

/** Con số và giới hạn web cần biết để hiện đúng (không bí mật). Không cần đăng nhập. */
@ApiTags('Cấu hình công khai')
@Public()
@Controller('public-config')
export class PublicConfigController {
  constructor(
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
  ) {}

  /**
   * `settings`: con số chính sách đang dùng (admin sửa); `limits`: giới hạn nhập liệu trong .env;
   * `shipping`: đang dùng GHN thật, GHN môi trường thử hay mô phỏng
   */
  @Get()
  async get() {
    const c = this.config;
    return {
      settings: await this.settings.publicValues(),
      limits: {
        shopLogoMaxMb: c.logoMaxMb,
        shopCoverMaxMb: c.coverMaxMb,
        bannerMaxMb: c.bannerMaxMb,
        productMaxImages: c.productMaxImages,
        productImageMaxMb: c.productImageMaxMb,
        variantMaxOptions: c.variantMaxOptions,
        priceMin: c.priceMin,
        priceMax: c.priceMax,
        weightMaxGrams: c.weightMaxGrams,
        stockMax: c.stockMax,
        voucherMaxDays: c.voucherMaxDays,
        reviewMaxImages: c.reviewMaxImages,
        reviewImageMaxMb: c.reviewImageMaxMb,
        returnMaxImages: c.returnMaxImages,
        returnImageMaxMb: c.returnImageMaxMb,
        chatImageMaxMb: c.chatImageMaxMb,
        reportMaxImages: c.reportMaxImages,
        reportImageMaxMb: c.reportImageMaxMb,
      },
      shipping: { simulated: !c.ghnToken, sandbox: !!c.ghnToken && c.ghnSandbox },
    };
  }
}
