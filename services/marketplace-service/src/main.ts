import './env';
import { NestFactory } from '@nestjs/core';
import { setupApp, swaggerEnabled } from '@san/nest-common';
import { AppModule } from './app.module';

export const API_PREFIX = 'api/market/v1';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Tiền tố API, mã lần vết, tài liệu API tự sinh ở /api/market/v1/docs (xem packages/nest-common)
  setupApp(app, {
    apiPrefix: API_PREFIX,
    title: 'marketplace-service API',
    description:
      'Shop, sản phẩm, giỏ hàng, đơn hàng, vận chuyển, đánh giá, chat. Quy ước chung: docs/api/README.md',
  });

  // Kubernetes tắt pod bằng SIGTERM: đóng cổng HTTP, chờ request và job đang chạy rồi mới thoát
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3002);
  await app.listen(port);
  console.log(
    `marketplace-service đang chạy ở cổng ${port}${swaggerEnabled() ? `, tài liệu API: http://localhost:${port}/${API_PREFIX}/docs` : ''}`,
  );
}

void bootstrap();
