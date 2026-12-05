import { QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from './api';

/**
 * Máy chủ lỗi (5xx), mất mạng hoặc chờ quá lâu: nhiều khối trên trang tự ẩn khi không tải được, người dùng không
 * biết vì sao trang trống. Báo một câu chung (một lần, không lặp) (Test 3, PR-09). Truy vấn tự hiện lỗi của mình
 * (ví dụ trang Sức khỏe hệ thống) gắn `meta: { silentError: true }` để không báo trùng.
 */
export function isServerProblem(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

/** TanStack Query: giữ dữ liệu đã tải, tự tải lại khi cần. Lỗi 4xx không thử lại. */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.meta?.silentError || !isServerProblem(error)) return;
      toast.error(
        'Máy chủ đang bận, một số phần của trang chưa tải được. Bạn tải lại trang sau ít phút.',
        {
          id: 'server-problem',
        },
      );
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
  },
});
