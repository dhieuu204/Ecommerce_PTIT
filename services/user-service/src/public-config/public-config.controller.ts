import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@san/nest-common';
import { AppConfig } from '../config';

/** Giới hạn web cần biết để hiện đúng (không bí mật). Không cần đăng nhập. */
@ApiTags('Cấu hình công khai')
@Public()
@Controller('public-config')
export class PublicConfigController {
  constructor(private readonly config: AppConfig) {}

  @Get()
  get() {
    const c = this.config;
    return {
      limits: {
        codeTtlMinutes: c.codeTtlMinutes,
        codeMaxAttempts: c.codeMaxAttempts,
        resendCooldownSeconds: c.resendCooldownSeconds,
        maxAddresses: c.maxAddresses,
      },
    };
  }
}
