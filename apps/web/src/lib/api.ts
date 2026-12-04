/**
 * Gọi API của 4 service qua cùng địa chỉ web (Vite proxy khi dev, Ingress khi chạy thật).
 * - Access token giữ trong bộ nhớ (không lưu localStorage), gửi kèm header Authorization.
 * - Refresh token nằm trong cookie httpOnly do user-service đặt; JavaScript không đọc được.
 * - Gặp 401 TOKEN_EXPIRED: tự làm mới vé một lần rồi gọi lại.
 */
import type { ErrorBody } from '@san/shared';
import type { SessionUser } from './types';

export const API = {
  user: '/api/user/v1',
  market: '/api/market/v1',
  payment: '/api/payment/v1',
  approval: '/api/approval/v1',
} as const;

/** Lỗi API theo dạng chung { code, message, details } (docs/api/README.md mục Lỗi) */
export class ApiError extends Error {
  // Khai báo trường tường minh (không dùng "readonly" trong constructor) để node --test chạy được file này
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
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

// ----- Vé đăng nhập (access token) và người đang đăng nhập -----

type Session = { status: 'loading' } | { status: 'guest' } | { status: 'user'; user: SessionUser };

let accessToken: string | null = null;
let session: Session = { status: 'loading' };
const listeners = new Set<() => void>();

export const sessionStore = {
  get: () => session,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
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

/**
 * Kết quả làm mới vé: `ok`; `rejected` = vé bị từ chối (hết hạn, đã thu hồi) nên đăng xuất;
 * `unavailable` = máy chủ lỗi tạm (5xx) hoặc mất mạng: giữ nguyên phiên, lần gọi sau thử lại (Test 3, PR-09).
 */
export type RenewResult = 'ok' | 'rejected' | 'unavailable';

let renewing: Promise<RenewResult> | null = null;

/** Phiên đang có người đăng nhập thì giữ khi máy chủ lỗi tạm; đang mở trang lần đầu thì coi như khách */
function keepUnlessUser() {
  if (session.status !== 'user') clearSession();
}

/**
 * Lấy vé mới bằng cookie refresh. Mỗi lần chỉ một yêu cầu làm mới (refresh token dùng một lần,
 * hai yêu cầu cùng lúc thì một cái sẽ bị từ chối).
 */
export function renewSession(): Promise<RenewResult> {
  renewing ??= (async (): Promise<RenewResult> => {
    try {
      const res = await fetch(`${API.user}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (res.status >= 500) {
        keepUnlessUser();
        return 'unavailable';
      }
      if (!res.ok) {
        clearSession();
        return 'rejected';
      }
      applyLogin((await res.json()) as LoginResult);
      return 'ok';
    } catch {
      keepUnlessUser();
      return 'unavailable';
    } finally {
      renewing = null;
    }
  })();
  return renewing;
}

/** Như renewSession, chỉ cần biết có vé mới hay không */
export const refreshSession = (): Promise<boolean> => renewSession().then((r) => r === 'ok');

const SERVER_BUSY = 'Máy chủ đang bận hoặc chưa chạy, bạn thử lại sau.';

/** Yêu cầu đọc (GET) chờ tối đa bấy nhiêu rồi báo lỗi, thay vì để trang chờ tải mãi */
const GET_TIMEOUT_MS = 30_000;

// ----- Gọi API -----

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Dữ liệu JSON gửi lên */
  body?: unknown;
  /** Gửi file (multipart) */
  formData?: FormData;
  /** Header Idempotency-Key cho API chống gửi lặp */
  idempotencyKey?: string;
  /** Tham số trên đường dẫn ?a=1&b=2 (bỏ giá trị rỗng) */
  query?: Record<string, string | number | undefined | null>;
}

export async function api<T>(
  path: string,
  options: RequestOptions = {},
  retried = false,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  let url = path;
  if (options.query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
    }
    if ([...params].length) url += `?${params}`;
  }

  const method = options.method ?? 'GET';
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'include',
      body:
        options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
      // Chỉ cắt yêu cầu đọc bị treo (database nghẽn...); thao tác ghi không cắt để khỏi gửi hai lần (Test 3, PR-09)
      signal: method === 'GET' ? AbortSignal.timeout(GET_TIMEOUT_MS) : undefined,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new ApiError(0, 'TIMEOUT', 'Máy chủ phản hồi quá lâu, bạn thử lại sau ít phút.');
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại.',
    );
  }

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
    const renewed = await renewSession();
    if (renewed === 'ok') return api<T>(path, options, true);
    // Máy chủ đăng nhập lỗi tạm: không đăng xuất người dùng, chỉ báo bận
    if (renewed === 'unavailable') throw new ApiError(503, 'SERVICE_UNAVAILABLE', SERVER_BUSY);
  }
  if (res.status === 401 && accessToken) clearSession();
  // Traefik chặn theo IP (tài liệu 24) trả 429 không có thân JSON
  if (res.status === 429 && !body.code) {
    throw new ApiError(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh. Đợi một phút rồi thử lại.');
  }
  throw new ApiError(
    res.status,
    body.code ?? 'INTERNAL_ERROR',
    body.message ?? (res.status >= 500 ? SERVER_BUSY : 'Có lỗi xảy ra.'),
    body.details,
  );
}

/**
 * Gửi POST và đọc phản hồi trả dần dạng NDJSON (mỗi dòng một JSON), ví dụ trợ lý AI. Lỗi trước khi bắt đầu trả
 * (giới hạn, quyền…) ném ApiError như `api()`; vé hết hạn thì làm mới một lần rồi gửi lại.
 */
export async function apiStream<E>(
  path: string,
  body: unknown,
  onEvent: (event: E) => void,
  signal?: AbortSignal,
  retried = false,
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại.',
    );
  }
  if (!res.ok || !res.body) {
    let err: Partial<ErrorBody> = {};
    try {
      err = (await res.json()) as ErrorBody;
    } catch {
      // không đúng dạng lỗi chung
    }
    if (res.status === 401 && err.code === 'TOKEN_EXPIRED' && !retried) {
      const renewed = await renewSession();
      if (renewed === 'ok') return apiStream(path, body, onEvent, signal, true);
      if (renewed === 'unavailable') throw new ApiError(503, 'SERVICE_UNAVAILABLE', SERVER_BUSY);
    }
    if (res.status === 401 && accessToken) clearSession();
    throw new ApiError(
      res.status,
      err.code ?? 'INTERNAL_ERROR',
      err.message ?? (res.status >= 500 ? 'Máy chủ đang bận, bạn thử lại sau.' : 'Có lỗi xảy ra.'),
      err.details,
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let nl = buffer.indexOf('\n');
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as E);
      nl = buffer.indexOf('\n');
    }
    if (done) break;
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as E);
}

/** Tải file cần đăng nhập (ví dụ ảnh biên lai trong bucket riêng tư), trả Blob */
export async function apiBlob(path: string, retried = false): Promise<Blob> {
  const res = await fetch(path, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    credentials: 'include',
  });
  if (res.status === 401 && !retried && (await refreshSession())) return apiBlob(path, true);
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Chưa tải được file.');
  return res.blob();
}

/** Mở trang đăng nhập Google (chuyển hẳn sang Google, xong quay về returnTo) */
export function startGoogleLogin(returnTo = '/') {
  window.location.href = `${API.user}/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`;
}
