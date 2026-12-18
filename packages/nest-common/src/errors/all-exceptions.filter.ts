import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ErrorBody } from '@san/shared';
import type { Response } from 'express';
import { currentCorrelationId } from '../context/request-context';
import { AppError } from './app-error';

/** Mã và câu thông báo mặc định cho các lỗi HTTP thường gặp. */
const DEFAULTS: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.'],
  401: ['UNAUTHENTICATED', 'Bạn cần đăng nhập.'],
  403: ['FORBIDDEN', 'Bạn không có quyền làm việc này.'],
  404: ['NOT_FOUND', 'Không tìm thấy.'],
  409: ['CONFLICT', 'Dữ liệu đã thay đổi, vui lòng tải lại.'],
  413: ['PAYLOAD_TOO_LARGE', 'Dữ liệu gửi lên quá lớn.'],
  429: ['TOO_MANY_REQUESTS', 'Bạn thao tác quá nhanh, vui lòng thử lại sau.'],
};

/**
 * Lỗi lúc đọc body của Express (thư viện body-parser): body quá lớn (mặc định 100 KB với JSON), JSON hỏng, bảng mã
 * lạ... Các lỗi này là lỗi của người gọi, có sẵn mã 4xx, nhưng không phải HttpException nên nếu không xử lý
 * riêng sẽ thành 500 (BM-06: body quá lớn phải trả 413).
 */
function requestReadError(e: unknown): { status: number; body: ErrorBody } | null {
  if (!(e instanceof Error)) return null;
  const { status, type, expose } = e as Error & {
    status?: unknown;
    type?: unknown;
    expose?: unknown;
  };
  if (typeof status !== 'number' || status < 400 || status >= 500 || expose !== true) return null;
  if (type === 'entity.parse.failed') {
    return {
      status: 400,
      body: { code: 'VALIDATION_ERROR', message: 'Dữ liệu gửi lên không đúng định dạng JSON.' },
    };
  }
  const [code, message] = DEFAULTS[status] ?? ['BAD_REQUEST', 'Yêu cầu không hợp lệ.'];
  return { status, body: { code, message } };
}

/** Biến mọi lỗi thành dạng chung { code, message, details } (docs/api/README.md, mục Lỗi). */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Lỗi');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = toErrorBody(exception);
    if (status >= 500) {
      this.logger.error(
        `[${currentCorrelationId()}] ${exception instanceof Error ? exception.stack : String(exception)}`,
      );
    }
    res.status(status).json(body);
  }
}

export function toErrorBody(exception: unknown): { status: number; body: ErrorBody } {
  if (exception instanceof AppError) {
    return {
      status: exception.status,
      body: { code: exception.code, message: exception.message, details: exception.details },
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const [code, message] = DEFAULTS[status] ?? ['ERROR', exception.message];
    return { status, body: { code, message } };
  }
  const client = requestReadError(exception);
  if (client) return client;
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: { code: 'INTERNAL_ERROR', message: 'Có lỗi hệ thống, vui lòng thử lại sau.' },
  };
}
