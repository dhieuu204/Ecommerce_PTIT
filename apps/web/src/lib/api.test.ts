import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { api, ApiError } from './api.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const respond = (status: number, body: string, type = 'text/plain') => {
  globalThis.fetch = async () => new Response(body, { status, headers: { 'Content-Type': type } });
};

it('429 của Traefik (thân chữ thường) thành lỗi RATE_LIMITED có câu tiếng Việt', async () => {
  respond(429, 'Too Many Requests');
  await assert.rejects(api('/api/user/v1/auth/login', { method: 'POST', body: {} }), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 429);
    assert.equal(e.code, 'RATE_LIMITED');
    assert.match(e.message, /thao tác quá nhanh/);
    return true;
  });
});

it('429 do ứng dụng trả (có mã lỗi riêng) giữ nguyên mã và câu của ứng dụng', async () => {
  respond(
    429,
    JSON.stringify({ code: 'RESEND_TOO_SOON', message: 'Bạn chờ 30 giây rồi gửi lại mã.' }),
    'application/json',
  );
  await assert.rejects(api('/api/user/v1/me/email/code', { method: 'POST' }), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.code, 'RESEND_TOO_SOON');
    assert.equal(e.message, 'Bạn chờ 30 giây rồi gửi lại mã.');
    return true;
  });
});
