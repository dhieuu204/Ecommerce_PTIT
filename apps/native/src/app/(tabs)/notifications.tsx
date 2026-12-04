import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  Row,
  T,
  type IconName,
} from '@/components/ui';
import {
  NOTIFICATIONS_KEY,
  useOpenNotification,
  useReadNotifications,
  useUnreadNotifications,
} from '@/features/notifications/hooks';
import type { AppNotification } from '@/lib/chat-types';
import { formatDateTime } from '@/lib/format';
import { API } from '@/lib/api';
import { usePagedList } from '@/lib/paging';
import { colors, radius } from '@/theme';

/** Icon theo nhóm loại thông báo (docs/api: NotificationType) */
function iconFor(type: string): IconName {
  if (type === 'CHAT_MESSAGE') return 'chatbubble-ellipses-outline';
  if (type === 'REFUND_DONE') return 'wallet-outline';
  if (type.startsWith('WITHDRAWAL')) return 'cash-outline';
  if (type.startsWith('DISPUTE')) return 'hammer-outline';
  if (type.includes('RETURN')) return 'return-down-back-outline';
  if (type.startsWith('SHOP_ORDER') || type.startsWith('ORDER')) return 'cube-outline';
  if (type.startsWith('SHOP')) return 'storefront-outline';
  return 'notifications-outline';
}

/** Tab Thông báo (MSG-02): mọi thông báo của tôi, mới nhất trước, lọc chưa đọc */
export default function NotificationsTab() {
  return (
    <RequireAuth>
      <NotificationList />
    </RequireAuth>
  );
}

function NotificationList() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const qc = useQueryClient();
  const list = usePagedList<AppNotification>(
    [...NOTIFICATIONS_KEY, 'list'],
    `${API.market}/me/notifications`,
    { unread: unreadOnly ? 'true' : undefined },
  );
  const unread = useUnreadNotifications();
  const { all } = useReadNotifications();
  const open = useOpenNotification();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Thông báo' }} />
      <Row between style={{ backgroundColor: colors.card, padding: 12 }}>
        <Row>
          <Chip label="Tất cả" active={!unreadOnly} onPress={() => setUnreadOnly(false)} />
          <Chip
            label={`Chưa đọc${unread.data ? ` (${unread.data})` : ''}`}
            active={unreadOnly}
            onPress={() => setUnreadOnly(true)}
          />
        </Row>
        <Button
          title="Đọc tất cả"
          icon="checkmark-done"
          variant="ghost"
          small
          disabled={!unread.data}
          loading={all.isPending}
          onPress={() => all.mutate()}
        />
      </Row>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(n) => n.id}
          ItemSeparatorComponent={Divider}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              colors={[colors.primary]}
              onRefresh={() => {
                void list.refetch();
                void qc.invalidateQueries({ queryKey: [...NOTIFICATIONS_KEY, 'unread'] });
              }}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="notifications-outline"
              title={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
              description="Khi đơn hàng, trả hàng hay tin nhắn có cập nhật, thông báo sẽ hiện ở đây."
            />
          }
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          renderItem={({ item: n }) => (
            <Pressable
              onPress={() => open(n)}
              style={{
                flexDirection: 'row',
                gap: 12,
                padding: 14,
                backgroundColor: n.read ? colors.card : colors.primarySoft,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.round,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: n.read ? colors.neutralSoft : colors.primary,
                }}
              >
                <Ionicons
                  name={iconFor(n.type)}
                  size={18}
                  color={n.read ? colors.muted : colors.onPrimary}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Row between style={{ alignItems: 'flex-start' }}>
                  <T bold={!n.read} style={{ flex: 1 }}>
                    {n.title}
                  </T>
                  {!n.read ? (
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: radius.round,
                        backgroundColor: colors.primary,
                        marginTop: 6,
                      }}
                    />
                  ) : null}
                </Row>
                <T variant="caption" color={colors.text}>
                  {n.content}
                </T>
                <T variant="caption">{formatDateTime(n.createdAt)}</T>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
