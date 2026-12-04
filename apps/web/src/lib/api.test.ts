import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { api, ApiError, applyLogin, clearSession, sessionStore } from './api.ts';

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

// ----- Làm mới vé khi máy chủ lỗi tạm (Test 3, PR-09) -----

const USER = { id: 'u1', email: 'a@b.vn', fullName: 'Người mua', avatarUrl: null, permissions: [] };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Gọi API trả 401 TOKEN_EXPIRED; gọi làm mới vé trả `refresh`; gọi lại sau khi có vé mới trả 200 */
function mockExpired(refresh: () => Response) {
  let calls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/refresh')) return refresh();
    calls += 1;
    return calls === 1
      ? json(401, { code: 'TOKEN_EXPIRED', message: 'Hết hạn' })
      : json(200, { ok: true });
  };
}

const login = () => applyLogin({ accessToken: 'old', expiresIn: 900, user: USER as never });

it('máy chủ đăng nhập lỗi 500 lúc làm mới vé: báo bận, KHÔNG đăng xuất', async () => {
  login();
  mockExpired(() => json(500, { code: 'INTERNAL_ERROR', message: 'Lỗi' }));
  await assert.rejects(api('/api/market/v1/me/orders'), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.code, 'SERVICE_UNAVAILABLE');
    return true;
  });
  assert.equal(sessionStore.get().status, 'user');
});

it('mất mạng lúc làm mới vé: vẫn giữ phiên', async () => {
  login();
  let first = true;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith('/auth/refresh')) throw new TypeError('Failed to fetch');
    if (first) {
      first = false;
      return json(401, { code: 'TOKEN_EXPIRED', message: 'Hết hạn' });
    }
    return json(200, {});
  };
  await assert.rejects(api('/api/market/v1/me/orders'));
  assert.equal(sessionStore.get().status, 'user');
});

it('vé bị từ chối (401) lúc làm mới: đăng xuất như trước', async () => {
  login();
  mockExpired(() => json(401, { code: 'UNAUTHENTICATED', message: 'Hết phiên' }));
  await assert.rejects(api('/api/market/v1/me/orders'));
  assert.equal(sessionStore.get().status, 'guest');
});

it('làm mới được thì gọi lại và trả kết quả', async () => {
  login();
  mockExpired(() => json(200, { accessToken: 'new', expiresIn: 900, user: USER }));
  assert.deepEqual(await api('/api/market/v1/me/orders'), { ok: true });
  assert.equal(sessionStore.get().status, 'user');
  clearSession();
});

it('yêu cầu đọc treo quá lâu: báo TIMEOUT bằng tiếng Việt thay vì chờ mãi', async () => {
  globalThis.fetch = async (_input, init) => {
    assert.ok(init?.signal, 'GET phải có hạn chờ');
    throw new DOMException('signal timed out', 'TimeoutError');
  };
  await assert.rejects(api('/api/market/v1/home-sections'), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.code, 'TIMEOUT');
    assert.match(e.message, /phản hồi quá lâu/);
    return true;
  });
});

it('thao tác ghi không bị cắt theo hạn chờ (tránh gửi hai lần)', async () => {
  let signal: AbortSignal | null | undefined;
  globalThis.fetch = async (_input, init) => {
    signal = init?.signal;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await api('/api/market/v1/checkout', { method: 'POST', body: {} });
  assert.equal(signal, undefined);
});
