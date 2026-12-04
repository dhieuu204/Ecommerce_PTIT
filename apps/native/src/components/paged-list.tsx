/**
 * Danh sách phân trang dùng chung (Kênh người bán, quản trị): đang tải, lỗi kèm nút thử lại, trống, kéo để tải
 * lại, cuộn tới cuối thì tải thêm. Nhận kết quả của usePagedList (lib/paging.ts) để màn hình vẫn đọc được
 * dữ liệu kèm theo trang đầu (ví dụ số đếm theo trạng thái).
 */
import type { ReactElement, ReactNode } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { EmptyState, ErrorState, Loading, T, type IconName } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import type { usePagedList } from '@/lib/paging';
import { colors, space } from '@/theme';

export interface PagedListProps<T> {
  list: ReturnType<typeof usePagedList<T>>;
  renderItem: (item: T) => ReactElement;
  keyOf: (item: T) => string;
  /** Phần cố định trên danh sách (tab, ô tìm, bộ lọc), không cuộn theo */
  header?: ReactNode;
  /** Dòng đầu trong danh sách (cuộn theo); mặc định "N kết quả" khi `showTotal` */
  listHeader?: ReactElement;
  showTotal?: boolean;
  /** Dòng cuối danh sách (ghi chú), hiện khi có dữ liệu và không đang tải thêm */
  listFooter?: ReactElement;
  emptyIcon?: IconName;
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  /** Việc làm thêm khi kéo để tải lại (ví dụ tải lại số đếm của tab) */
  onRefresh?: () => void;
}

export function PagedList<T>({
  list,
  renderItem,
  keyOf,
  header,
  listHeader,
  showTotal = false,
  listFooter,
  emptyIcon = 'file-tray-outline',
  emptyTitle = 'Chưa có dữ liệu',
  emptyText,
  emptyAction,
  onRefresh,
}: PagedListProps<T>) {
  const top =
    listHeader ??
    (showTotal && list.total > 0 ? (
      <T variant="caption">{formatNumber(list.total)} kết quả</T>
    ) : undefined);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={keyOf}
          renderItem={({ item }) => renderItem(item)}
          contentContainerStyle={{ padding: space.md, gap: 10, flexGrow: 1 }}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching && !list.isFetchingNextPage}
              onRefresh={() => {
                void list.refetch();
                onRefresh?.();
              }}
              colors={[colors.primary]}
            />
          }
          ListHeaderComponent={top}
          ListEmptyComponent={
            <EmptyState
              icon={emptyIcon}
              title={emptyTitle}
              description={emptyText}
              action={emptyAction}
            />
          }
          ListFooterComponent={
            list.isFetchingNextPage ? (
              <Loading full={false} />
            ) : list.items.length ? (
              listFooter
            ) : undefined
          }
        />
      )}
    </View>
  );
}
