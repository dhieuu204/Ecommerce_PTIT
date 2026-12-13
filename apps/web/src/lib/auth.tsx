import { useSyncExternalStore } from 'react';
import { API, api, applyLogin, clearSession, sessionStore, type LoginResult } from './api';
import type { Permission } from './types';

/** Người đang đăng nhập: { status: 'loading' | 'guest' | 'user', user? } */
export function useSession() {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get);
}

/** Người đang đăng nhập hoặc null */
export function useCurrentUser() {
  const s = useSession();
  return s.status === 'user' ? s.user : null;
}

/**
 * Tài khoản quản trị (có bộ quyền) là tài khoản nhân viên riêng (tài liệu 28): không mua, không bán, không làm CTV.
 * Giao diện ẩn giỏ, chat, Kênh người bán; server vẫn tự chặn.
 */
export function useIsStaff() {
  const user = useCurrentUser();
  return !!user && user.permissions.length > 0;
}

export function hasAnyPermission(perms: Permission[] | undefined, needed: Permission[]) {
  return !!perms && needed.some((p) => perms.includes(p));
}

/** Đăng nhập bằng mật khẩu ở trang chung (khách và quản trị viên dùng chung, tài liệu 28); trả người vừa đăng nhập */
export async function login(email: string, password: string) {
  const result = await api<LoginResult>(`${API.user}/auth/login`, {
    method: 'POST',
    body: { email, password },
  });
  applyLogin(result);
  return result.user;
}

export async function verifyEmail(email: string, code: string) {
  applyLogin(
    await api<LoginResult>(`${API.user}/auth/verify-email`, {
      method: 'POST',
      body: { email, code },
    }),
  );
}

export async function logout() {
  try {
    await api(`${API.user}/auth/logout`, { method: 'POST' });
  } finally {
    clearSession();
  }
}
