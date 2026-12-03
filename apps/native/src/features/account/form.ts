/** Quy tắc kiểm form dùng chung (giống apps/web/src/components/form-bits.tsx) */
import { ApiError } from '@/lib/api';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_PATTERN = /^0\d{9}$/;

/** Kiểm mật khẩu mới: 8–72 ký tự. Trả lỗi hoặc undefined */
export function checkNewPassword(p: string): string | undefined {
  if (!p) return 'Vui lòng nhập mật khẩu.';
  if (p.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (p.length > 72) return 'Mật khẩu tối đa 72 ký tự.';
  return undefined;
}

/** Lỗi từng ô từ API (details.fields), không có thì trả { form: message } */
export function apiFieldErrors(e: unknown): Record<string, string> {
  if (e instanceof ApiError && Object.keys(e.fields).length) return e.fields;
  return { form: e instanceof Error ? e.message : 'Có lỗi xảy ra.' };
}

/** Che bớt email: an***@gmail.com */
export function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  if (!name || !domain) return email;
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
}
