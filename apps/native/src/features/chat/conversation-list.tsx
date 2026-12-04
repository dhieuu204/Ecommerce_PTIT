import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import {
  Avatar,
  CountBadge,
  Divider,
  EmptyState,
  ErrorState,
  Img,
  Loading,
  Row,
  T,
} from '@/components/ui';
import type { ChatRole } from '@/lib/chat-types';
import { colors } from '@/theme';
import { useConversations } from './hooks';
import { useRealtime } from './realtime';
import { chatTime } from './time';

/** Danh sách cuộc trò chuyện (người mua hoặc shop), mới nhất trước */
export function ConversationList({ role }: { role: ChatRole }) {
  useRealtime();
  const list = useConversations(role);
  const basePath = role === 'BUYER' ? '/chat' : '/seller/chat';
  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data.pages.flatMap((p) => p.items);
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.card }}
      data={items}
      keyExtractor={(c) => c.id}
      ItemSeparatorComponent={() => <Divider style={{ marginLeft: 68 }} />}
      onEndReached={() => {
        if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
      }}
      refreshControl={
        <RefreshControl
          refreshing={list.isRefetching}
          onRefresh={() => void list.refetch()}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        <EmptyState
          icon="chatbubbles-outline"
          title="Chưa có cuộc trò chuyện"
          description={
            role === 'BUYER'
              ? 'Bấm “Chat với shop” ở trang sản phẩm, trang shop hoặc đơn hàng để hỏi shop.'
              : 'Khi người mua nhắn cho shop, cuộc trò chuyện sẽ hiện ở đây.'
          }
        />
      }
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      renderItem={({ item: c }) => {
        const name = role === 'BUYER' ? c.shop.name : c.buyer.name;
        return (
          <Pressable
            onPress={() => router.push(`${basePath}/${c.id}` as never)}
            style={({ pressed }) => [
              { flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' },
              pressed && { backgroundColor: colors.subtle },
            ]}
          >
            {role === 'BUYER' ? (
              c.shop.logoUrl ? (
                <Img uri={c.shop.logoUrl} size={44} rounded />
              ) : (
                <Avatar name={c.shop.name} size={44} />
              )
            ) : (
              <Avatar name={c.buyer.name} size={44} />
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Row between>
                <T bold={c.unread > 0} numberOfLines={1} style={{ flex: 1 }}>
                  {name}
                </T>
                <T variant="caption">{chatTime(c.lastMessageAt)}</T>
              </Row>
              <Row between>
                <T
                  variant="caption"
                  color={c.unread ? colors.text : undefined}
                  numberOfLines={1}
                  style={{ flex: 1 }}
                >
                  {c.lastMessagePreview ?? 'Chưa có tin nhắn'}
                </T>
                <CountBadge count={c.unread} />
              </Row>
            </View>
          </Pressable>
        );
      }}
    />
  );
}
