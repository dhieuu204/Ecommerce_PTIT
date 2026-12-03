import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

/** TanStack Query: giữ dữ liệu đã tải, tự tải lại khi cần. Lỗi 4xx không thử lại. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
  },
});

/** Thông báo lỗi dễ đọc cho người dùng */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Có lỗi xảy ra.';
}
