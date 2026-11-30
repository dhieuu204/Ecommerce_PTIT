import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, SettingsService } from '@san/nest-common';
import { AppConfig } from '../config';
import { COD_FILE_MAX_MB } from '../reconciliation/cod-reconciliation.service';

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
   * `settings`: con số chính sách đang dùng (admin sửa); `limits`: giới hạn nhập liệu;
   * `payment`: đang dùng VNPay thật, VNPay môi trường thử hay cổng mô phỏng
   */
  @Get()
  async get() {
    const c = this.config;
    return {
      settings: await this.settings.publicValues(),
      limits: { receiptMaxMb: c.receiptMaxMb, codFileMaxMb: COD_FILE_MAX_MB },
      payment: { simulated: !c.vnpayConfigured, sandbox: c.vnpayConfigured && c.vnpaySandbox },
    };
  }
}
