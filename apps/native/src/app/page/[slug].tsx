/**
 * Trang nội dung admin soạn (ADM-05), như apps/web/src/pages/content-page.tsx: chính sách, hướng dẫn, giới thiệu.
 * Link web /trang/<đường dẫn> mở màn này (lib/site-link.ts). Nội dung là chữ định dạng đơn giản, không phải HTML.
 */
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { EmptyState, ErrorState, Loading, T } from '@/components/ui';
import { RichText } from '@/components/rich-text';
import { API, api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cardStyle, space } from '@/theme';

interface PageContent {
  slug: string;
  title: string;
  content: string;
  updatedAt: string;
}

export default function ContentPageScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const page = useQuery({
    queryKey: ['shopping', 'content-page', slug],
    queryFn: () => api<PageContent>(`${API.market}/pages/${encodeURIComponent(slug)}`),
    enabled: !!slug,
  });

  let body;
  if (page.isPending) body = <Loading />;
  else if (page.error instanceof ApiError && page.error.status === 404) {
    body = <EmptyState icon="document-outline" title="Không tìm thấy trang này" />;
  } else if (page.isError) {
    body = <ErrorState error={page.error} onRetry={() => void page.refetch()} />;
  } else {
    body = (
      <ScrollView
        contentContainerStyle={{ padding: space.md }}
        refreshControl={
          <RefreshControl refreshing={page.isRefetching} onRefresh={() => void page.refetch()} />
        }
      >
        <View style={[cardStyle, { gap: space.sm }]}>
          <T variant="title">{page.data.title}</T>
          <T variant="caption">Cập nhật {formatDate(page.data.updatedAt)}</T>
          <RichText text={page.data.content} />
        </View>
      </ScrollView>
    );
  }
  return (
    <>
      <Stack.Screen options={{ title: page.data?.title ?? 'Thông tin' }} />
      {body}
    </>
  );
}
