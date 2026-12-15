import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { correlationMiddleware } from './context/request-context';
import { swaggerEnabled } from './runtime';

export interface SetupAppOptions {
  /** Tiền tố API của service, ví dụ 'api/user/v1' (Ingress chuyển theo tiền tố) */
  apiPrefix: string;
  /** Tên trên trang tài liệu, ví dụ 'user-service API' */
  title: string;
  description: string;
}

/**
 * Phản hồi API mặc định không được lưu ở trình duyệt hay proxy (BM-07): hồ sơ, đơn hàng, ví... không nằm lại trong bộ
 * nhớ đệm của máy dùng chung sau khi đăng xuất. API công khai muốn cho lưu thì tự khai báo, ví dụ
 * @Header('Cache-Control', 'public, max-age=60'): Nest đặt header đó lúc trả lời nên ghi đè giá trị này.
 */
export function noStoreMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * Cấu hình chung cho main.ts của mọi service:
 * - Mọi API nằm dưới `apiPrefix`, riêng /health để ngoài cho Kubernetes kiểm tra.
 * - Mỗi request có mã lần vết X-Correlation-Id (nhận từ header hoặc sinh mới, trả lại trong response).
 * - Phản hồi mặc định kèm Cache-Control: no-store (noStoreMiddleware).
 * - IP người gọi lấy từ X-Forwarded-For, chỉ khi request tới qua mạng nội bộ (NGINX, Traefik trong cụm).
 * - Tài liệu API tự sinh: /<apiPrefix>/docs (giao diện), /<apiPrefix>/docs-json (file OpenAPI). Production tắt,
 *   đặt SWAGGER_ENABLED=true để mở.
 * Test e2e cũng gọi hàm này để app giống hệt khi chạy thật.
 */
export function setupApp(app: INestApplication, options: SetupAppOptions): void {
  app.setGlobalPrefix(options.apiPrefix, { exclude: ['health'] });
  app.use(correlationMiddleware);
  app.use(noStoreMiddleware);
  const server = app.getHttpAdapter().getInstance() as {
    set?: (name: string, value: string) => void;
  };
  server.set?.('trust proxy', 'loopback, linklocal, uniquelocal');
  if (!swaggerEnabled()) return;
  const config = new DocumentBuilder()
    .setTitle(options.title)
    .setDescription(options.description)
    .setVersion('1.0')
    .addServer('/')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(`${options.apiPrefix}/docs`, app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
