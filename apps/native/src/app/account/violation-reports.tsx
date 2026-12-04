import { router, Stack } from 'expo-router';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  Row,
  T,
} from '@/components/ui';
import { EvidenceGallery } from '@/components/private-image';
import { MY_REPORTS_KEY } from '@/features/account/keys';
import { REPORT_STATUS, REPORT_TARGET_LABEL } from '@/features/admin/moderation';
import { API } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { Report } from '@/lib/moderation-types';
import { usePagedList } from '@/lib/paging';
import { colors, radius } from '@/theme';

/**
 * Tài khoản › Báo cáo vi phạm (MOD-01): các báo cáo sản phẩm/shop của tôi, mới nhất trước, kèm kết quả
 * và ghi chú của sàn khi đã xử lý (approval không gửi thông báo nên người báo cáo xem ở đây).
 */
export default function MyViolationReportsScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Báo cáo vi phạm' }} />
      <ReportList />
    </RequireAuth>
  );
}

function ReportList() {
  const list = usePagedList<Report>(
    [...MY_REPORTS_KEY, 'list'],
    `${API.approval}/me/reports`,
    {},
    { pageSize: 10 },
  );
  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.items}
      keyExtractor={(r) => r.id}
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 12, gap: 10 }}
      onEndReached={list.loadMore}
      refreshControl={
        <RefreshControl
          refreshing={list.isRefetching}
          onRefresh={() => void list.refetch()}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={
        <T variant="caption">
          Báo cáo trên trang của họ. Bộ phận kiểm duyệt xử lý xong, kết quả hiện ở đây.
        </T>
      }
      ListEmptyComponent={
        <EmptyState
          icon="flag-outline"
          title="Bạn chưa gửi báo cáo nào"
          description="Thấy hàng giả, lừa đảo hay thông tin sai sự thật? Hãy báo cho sàn để được xem xét."
        />
      }
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      renderItem={({ item }) => <ReportCard report={item} />}
    />
  );
}

function ReportCard({ report: r }: { report: Report }) {
  const st = REPORT_STATUS[r.status];
  const open = () =>
    router.push(r.targetType === 'SHOP' ? `/shop/${r.targetId}` : `/product/${r.targetId}`);
  return (
    <Card style={{ gap: 8 }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Img
          uri={r.targetImage}
          size={52}
          rounded={r.targetType === 'SHOP'}
          style={r.targetType === 'SHOP' ? undefined : { borderRadius: radius.sm }}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="caption">{REPORT_TARGET_LABEL[r.targetType]}</T>
          <Pressable onPress={open}>
            <T bold numberOfLines={2} color={colors.primary}>
              {r.targetName}
            </T>
          </Pressable>
          <T variant="caption">
            {r.reasonLabel || r.reason} · gửi {formatDateTime(r.createdAt)}
          </T>
        </View>
        <Badge label={st.label} tone={st.tone} />
      </Row>
      {r.note ? <T>{r.note}</T> : null}
      {r.images.length > 0 ? <EvidenceGallery keys={r.images} /> : null}
      {r.status !== 'PENDING' ? (
        <View
          style={{
            flexDirection: 'row',
            gap: 8,
            borderRadius: radius.sm,
            padding: 10,
            backgroundColor: r.status === 'RESOLVED' ? colors.successSoft : colors.neutralSoft,
          }}
        >
          <Ionicons
            name={r.status === 'RESOLVED' ? 'checkmark-circle' : 'information-circle'}
            size={18}
            color={r.status === 'RESOLVED' ? colors.success : colors.muted}
          />
          <View style={{ flex: 1 }}>
            <T bold>
              {r.status === 'RESOLVED'
                ? 'Sàn đã xử lý vi phạm theo báo cáo của bạn'
                : 'Sàn xem xét và chưa thấy vi phạm'}
            </T>
            {r.adminNote ? <T>{r.adminNote}</T> : null}
            {r.handledAt ? <T variant="caption">{formatDateTime(r.handledAt)}</T> : null}
          </View>
        </View>
      ) : null}
    </Card>
  );
}
