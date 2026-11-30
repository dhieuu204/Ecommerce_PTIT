import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, SettingsService } from '@san/nest-common';

/** Con số chính sách người mua, người bán cần biết (không gồm ngưỡng kiểm tra đơn). Không cần đăng nhập. */
@ApiTags('Cấu hình công khai')
@Public()
@Controller('public-config')
export class PublicConfigController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  async get() {
    return { settings: await this.settings.publicValues() };
  }
}
