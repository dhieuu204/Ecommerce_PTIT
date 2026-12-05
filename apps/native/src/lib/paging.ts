import type { Page } from '@san/shared';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { api, type RequestOptions } from './api';

/**
 * Danh sách phân trang kiểu { items, page, pageSize, total } (docs/api/README.md), tải thêm khi cuộn tới cuối.
 * Dùng với FlatList: data={list.items} onEndReached={list.loadMore}.
 */
export function usePagedList<T, P extends Page<T> = Page<T>>(
  key: QueryKey,
  path: string,
  query: RequestOptions['query'] = {},
  options: { pageSize?: number; enabled?: boolean } = {},
) {
  const pageSize = options.pageSize ?? 20;
  const q = useInfiniteQuery({
    queryKey: [...key, query],
    queryFn: ({ pageParam }) => api<P>(path, { query: { ...query, page: pageParam, pageSize } }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
    enabled: options.enabled ?? true,
  });
  return {
    ...q,
    items: q.data?.pages.flatMap((p) => p.items) ?? [],
    total: q.data?.pages[0]?.total ?? 0,
    /** Trang đầu nguyên vẹn, để đọc thêm trường ngoài `items` (ví dụ `search` của GET /products) */
    firstPage: q.data?.pages[0],
    loadMore: () => {
      if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
    },
  };
}
