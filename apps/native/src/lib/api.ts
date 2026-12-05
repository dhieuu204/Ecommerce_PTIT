/**
 * Gọi API của 4 service qua địa chỉ máy chủ (SERVER_URL), giống bản web (apps/web/src/lib/api.ts):
 * - Access token giữ trong bộ nhớ, gửi kèm header Authorization.
 * - Refresh token: máy chủ đặt cookie httpOnly `san_refresh`. App không có trình duyệt nên tự đọc cookie đó từ
 *   header Set-Cookie, lưu trong SecureStore và tự gửi lại (header Cookie) khi làm mới vé hoặc đăng xuất.
 *   Không dùng kho cookie của hệ điều hành (credentials: 'omit'), vì cookie có cờ Secure bị bỏ khi chạy http.
 * - Gặp 401 TOKEN_EXPIRED: tự làm mới vé một lần rồi gọi lại (vé đã được yêu cầu khác làm mới thì gọi lại luôn).
 * - Gặp 429 không có thân JSON (Traefik giới hạn theo IP): báo RATE_LIMITED.
 */
import type { ErrorBody } from '@san/shared';
import * as SecureStore from 'expo-secure-store';
import { SERVER_URL } from './config';
import { getDeviceId } from './device-id';
import type { SessionUser } from './types';

export const API = {
  user: '/api/user/v1',
  market: '/api/market/v1',
  payment: '/api/payment/v1',
  approval: '/api/approval/v1',
} as const;

/** Lỗi API theo dạng chung { code, message, details } (docs/api/README.md mục Lỗi) */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }

  /** Lỗi từng ô của form (details.fields), ví dụ { email: 'Email không hợp lệ.' } */
  get fields(): Record<string, string> {
    return (this.details.fields as Record<string, string> | undefined) ?? {};
  }
}

export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

// ----- Refresh token (cookie san_refresh) -----

const REFRESH_KEY = 'hk-refresh-token';
const REFRESH_COOKIE = 'san_refresh';

async function readRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    return null;
  }
}

/** Lưu refresh token mới nếu phản hồi có Set-Cookie san_refresh (đăng nhập, làm mới vé, xác minh email) */
async function captureRefreshCookie(res: Response): Promise<void> {
  const header = res.headers.get('set-cookie');
  if (!header) return;
  const m = new RegExp(`${REFRESH_COOKIE}=([^;,\\s]*)`).exec(header);
  if (!m) return;
  try {
    if (m[1]) await SecureStore.setItemAsync(REFRESH_KEY, m[1]);
    else await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // máy không lưu được: phiên chỉ sống tới khi tắt app
  }
}

async function forgetRefreshToken() {
  try {
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // bỏ qua
  }
}

// ----- Vé đăng nhập (access token) và người đang đăng nhập -----

type Session = { status: 'loading' } | { status: 'guest' } | { status: 'user'; user: SessionUser };

let accessToken: string | null = null;
let session: Session = { status: 'loading' };
const listeners = new Set<() => void>();

export const sessionStore = {
  get: () => session,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

function setSession(next: Session) {
  session = next;
  listeners.forEach((l) => l());
}

/** Lưu kết quả đăng nhập (sau đăng nhập, xác minh email, làm mới vé) */
export function applyLogin(result: LoginResult) {
  accessToken = result.accessToken;
  setSession({ status: 'user', user: result.user });
}

/** Vé đang dùng (để kết nối Socket.IO), null khi chưa đăng nhập */
export const getAccessToken = () => accessToken;

export function clearSession() {
  accessToken = null;
  setSession({ status: 'guest' });
}

let refreshing: Promise<boolean> | null = null;

/**
 * Làm mới thất bại vì mạng hoặc máy chủ (5xx): giữ phiên và refresh token để thử lại sau.
 * Riêng lúc mở app (phiên còn "loading") thì coi như khách để màn hình không chờ mãi; refresh token vẫn giữ,
 * lần sau mở app sẽ khôi phục được.
 */
function keepSessionAfterFailedRefresh() {
  if (session.status === 'loading') setSession({ status: 'guest' });
}

/**
 * Lấy vé mới bằng refresh token đã lưu. Mỗi lần chỉ một yêu cầu làm mới (refresh token dùng một lần).
 * Gọi lúc mở app để khôi phục phiên. Chỉ xóa phiên khi không có refresh token hoặc máy chủ trả 401
 * (refresh token hết hạn/bị thu hồi); lỗi mạng hay 5xx thì giữ nguyên phiên.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const token = await readRefreshToken();
      if (!token) {
        clearSession();
        return false;
      }
      const res = await fetch(`${SERVER_URL}${API.user}/auth/refresh`, {
        method: 'POST',
        credentials: 'omit',
        headers: { Cookie: `${REFRESH_COOKIE}=${token}` },
      });
      if (res.status === 401) {
        await forgetRefreshToken();
        clearSession();
        return false;
      }
      if (!res.ok) {
        keepSessionAfterFailedRefresh();
        return false;
      }
      await captureRefreshCookie(res);
      applyLogin((await res.json()) as LoginResult);
      return true;
    } catch {
      keepSessionAfterFailedRefresh();
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * Gặp 401 TOKEN_EXPIRED với vé `usedToken`: nếu một yêu cầu khác đã làm mới vé trong lúc chờ thì
 * dùng luôn vé mới, khỏi làm mới lần nữa (refresh token dùng một lần).
 */
async function renewAfterExpired(usedToken: string | null): Promise<boolean> {
  if (accessToken && accessToken !== usedToken) return true;
  return refreshSession();
}

/** Dựng ApiError từ phản hồi lỗi (thân JSON dạng chung nếu có) */
function toApiError(status: number, body: Partial<ErrorBody>): ApiError {
  // Traefik chặn theo IP (tài liệu 24) trả 429 không có thân JSON
  if (status === 429 && !body.code) {
    return new ApiError(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh. Đợi một phút rồi thử lại.');
  }
  return new ApiError(
    status,
    body.code ?? 'INTERNAL_ERROR',
    body.message ??
      (status >= 500 ? 'Máy chủ đang bận hoặc chưa chạy, bạn thử lại sau.' : 'Có lỗi xảy ra.'),
    body.details,
  );
}

const NETWORK_MESSAGE = 'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại.';

/** Yêu cầu đọc (GET) chờ tối đa bấy nhiêu rồi báo lỗi, thay vì để màn hình chờ tải mãi (như web) */
const GET_TIMEOUT_MS = 30_000;

/**
 * fetch có hẹn giờ: hết `ms` mà máy chủ chưa trả lời thì hủy và báo TIMEOUT. Chỉ dùng cho GET: thao tác ghi
 * không cắt giữa chừng, để khỏi gửi hai lần khi máy chủ thật ra đã nhận (giống web, Test 3 PR-09).
 */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'TIMEOUT', 'Máy chủ phản hồi quá lâu, bạn thử lại sau ít phút.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ----- Gọi API -----

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Dữ liệu JSON gửi lên */
  body?: unknown;
  /** Gửi file (multipart) */
  formData?: FormData;
  /** Header Idempotency-Key cho API chống gửi lặp */
  idempotencyKey?: string;
  /** P7: gửi kèm mã thiết bị (header X-Device-Id) để chống gian lận; chỉ dùng khi đặt hàng */
  withDeviceId?: boolean;
  /** Tham số trên đường dẫn ?a=1&b=2 (bỏ giá trị rỗng) */
  query?: Record<string, string | number | boolean | undefined | null>;
}

export function buildUrl(path: string, query?: RequestOptions['query']) {
  let url = path.startsWith('http') ? path : SERVER_URL + path;
  if (query) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      }
    }
    if (parts.length) url += (url.includes('?') ? '&' : '?') + parts.join('&');
  }
  return url;
}

export async function api<T>(
  path: string,
  options: RequestOptions = {},
  retried = false,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const usedToken = accessToken;
  if (usedToken) headers.Authorization = `Bearer ${usedToken}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options.withDeviceId) {
    const deviceId = await getDeviceId();
    if (deviceId) headers['X-Device-Id'] = deviceId;
  }
  // Đăng xuất cần cookie refresh để máy chủ thu hồi đúng phiên
  if (path.endsWith('/auth/logout')) {
    const token = await readRefreshToken();
    if (token) headers.Cookie = `${REFRESH_COOKIE}=${token}`;
  }

  const method = options.method ?? 'GET';
  const url = buildUrl(path, options.query);
  const init: RequestInit = {
    method,
    headers,
    credentials: 'omit',
    body:
      options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  };
  let res: Response;
  try {
    res =
      method === 'GET' ? await fetchWithTimeout(url, init, GET_TIMEOUT_MS) : await fetch(url, init);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
  }

  await captureRefreshCookie(res);

  if (res.ok) {
    if (res.status === 204 || res.status === 202) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  let body: Partial<ErrorBody> = {};
  try {
    body = (await res.json()) as ErrorBody;
  } catch {
    // máy chủ trả lỗi không đúng dạng (ví dụ proxy báo service chưa chạy)
  }
  if (res.status === 401 && body.code === 'TOKEN_EXPIRED' && !retried) {
    if (await renewAfterExpired(usedToken)) return api<T>(path, options, true);
    // Làm mới không được: refresh token hỏng thì refreshSession() đã xóa phiên; lỗi mạng/5xx thì giữ phiên
    throw toApiError(res.status, body);
  }
  if (res.status === 401 && accessToken) clearSession();
  throw toApiError(res.status, body);
}

/**
 * Tạo phần file cho FormData từ ảnh chọn bằng expo-image-picker.
 * React Native gửi file bằng { uri, name, type } thay cho Blob.
 */
export function fileField(asset: {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}) {
  const name = asset.fileName ?? asset.uri.split('/').pop() ?? 'image.jpg';
  return { uri: asset.uri, name, type: asset.mimeType ?? 'image/jpeg' } as unknown as Blob;
}

/** Đã đăng xuất: quên refresh token trên máy */
export async function forgetSession() {
  await forgetRefreshToken();
  clearSession();
}

/**
 * Gọi API trả về dần dạng NDJSON (mỗi dòng một sự kiện JSON), ví dụ câu trả lời của trợ lý AI.
 * Dùng fetch của expo (đọc được luồng dữ liệu, fetch mặc định của React Native thì không). Lỗi HTTP ném ApiError
 * như api(); access token hết hạn thì làm mới phiên rồi gửi lại một lần.
 */
export async function apiStream<E>(
  path: string,
  body: unknown,
  onEvent: (event: E) => void,
  signal?: AbortSignal,
  retried = false,
): Promise<void> {
  const { fetch: streamFetch } = await import('expo/fetch');
  const headers: Record<string, string> = {
    Accept: 'application/x-ndjson',
    'Content-Type': 'application/json',
  };
  const usedToken = accessToken;
  if (usedToken) headers.Authorization = `Bearer ${usedToken}`;
  let res: Awaited<ReturnType<typeof streamFetch>>;
  try {
    res = await streamFetch(buildUrl(path), {
      method: 'POST',
      headers,
      credentials: 'omit',
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
  }
  if (!res.ok) {
    let err: Partial<ErrorBody> = {};
    try {
      err = (await res.json()) as ErrorBody;
    } catch {
      // không đúng dạng lỗi chung
    }
    if (res.status === 401 && err.code === 'TOKEN_EXPIRED' && !retried) {
      if (await renewAfterExpired(usedToken)) return apiStream(path, body, onEvent, signal, true);
      // như api(): phiên đã được refreshSession() xử lý
      throw toApiError(res.status, err);
    }
    if (res.status === 401 && accessToken) clearSession();
    throw toApiError(res.status, err);
  }
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = (final: boolean) => {
    const lines = buffer.split('\n');
    buffer = final ? '' : (lines.pop() ?? '');
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        onEvent(JSON.parse(line) as E);
      } catch {
        // dòng hỏng thì bỏ qua
      }
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    flush(false);
  }
  buffer += decoder.decode();
  flush(true);
}

/**
 * Tải nội dung nhị phân cần đăng nhập (ví dụ file Excel), như apiBlob của web. Xử lý lỗi và làm mới phiên như
 * api(); không có hẹn giờ 30 giây vì file lớn có thể tải lâu hơn.
 */
export async function apiBytes(
  path: string,
  query?: RequestOptions['query'],
  retried = false,
): Promise<Uint8Array> {
  const { fetch: binFetch } = await import('expo/fetch');
  const headers: Record<string, string> = {};
  const usedToken = accessToken;
  if (usedToken) headers.Authorization = `Bearer ${usedToken}`;
  let res: Awaited<ReturnType<typeof binFetch>>;
  try {
    res = await binFetch(buildUrl(path, query), { method: 'GET', headers, credentials: 'omit' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
  }
  if (res.ok) return new Uint8Array(await res.arrayBuffer());
  let err: Partial<ErrorBody> = {};
  try {
    err = (await res.json()) as ErrorBody;
  } catch {
    // không đúng dạng lỗi chung
  }
  if (res.status === 401 && err.code === 'TOKEN_EXPIRED' && !retried) {
    if (await renewAfterExpired(usedToken)) return apiBytes(path, query, true);
    throw toApiError(res.status, err);
  }
  if (res.status === 401 && accessToken) clearSession();
  throw toApiError(res.status, err);
}
