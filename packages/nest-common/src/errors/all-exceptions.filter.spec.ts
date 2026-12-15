import { NotFoundException } from '@nestjs/common';
import { toErrorBody } from './all-exceptions.filter';
import { AppError } from './app-error';

/** Lỗi do body-parser ném ra (thư viện http-errors): có status, expose, type */
const readError = (status: number, type: string) =>
  Object.assign(new Error('request error'), {
    status,
    statusCode: status,
    expose: status < 500,
    type,
  });

describe('toErrorBody', () => {
  it('AppError và HttpException giữ nguyên mã', () => {
    expect(toErrorBody(new AppError(409, 'CONFLICT_X', 'Trùng.'))).toEqual({
      status: 409,
      body: { code: 'CONFLICT_X', message: 'Trùng.', details: undefined },
    });
    expect(toErrorBody(new NotFoundException())).toEqual({
      status: 404,
      body: { code: 'NOT_FOUND', message: 'Không tìm thấy.' },
    });
  });

  it('BM-06: body quá lớn → 413 PAYLOAD_TOO_LARGE, không phải 500', () => {
    expect(toErrorBody(readError(413, 'entity.too.large'))).toEqual({
      status: 413,
      body: { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu gửi lên quá lớn.' },
    });
  });

  it('JSON hỏng → 400; mã 4xx khác của bộ đọc body giữ mã', () => {
    expect(toErrorBody(readError(400, 'entity.parse.failed'))).toMatchObject({
      status: 400,
      body: { code: 'VALIDATION_ERROR' },
    });
    expect(toErrorBody(readError(415, 'charset.unsupported'))).toMatchObject({
      status: 415,
      body: { code: 'BAD_REQUEST' },
    });
  });

  it('lỗi lạ, hoặc có status nhưng không đánh dấu expose, vẫn là 500', () => {
    expect(toErrorBody(new Error('lỗi lạ')).status).toBe(500);
    expect(toErrorBody(Object.assign(new Error('x'), { status: 413 })).status).toBe(500);
    expect(toErrorBody(readError(503, 'x')).status).toBe(500);
  });
});
