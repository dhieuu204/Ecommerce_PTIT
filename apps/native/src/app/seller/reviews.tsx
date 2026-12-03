import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Sheet,
  StatTile,
  T,
  Tabs,
} from '@/components/ui';
import { ProductThumb, SELLER_REVIEWS_KEY } from '@/features/seller/shared';
import { API, api } from '@/lib/api';
import type { SellerReview, SellerReviewPage } from '@/lib/engagement-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { errorMessage } from '@/lib/query';
import { colors, radius } from '@/theme';

const REPLY_MAX = 1000;
type Replied = '' | 'true' | 'false';

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <Row gap={1}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={value >= n ? 'star' : value >= n - 0.5 ? 'star-half' : 'star-outline'}
          size={size}
          color={colors.warning}
        />
      ))}
    </Row>
  );
}

/**
 * Kênh người bán › Đánh giá (ENG-02): đánh giá của mọi sản phẩm trong shop, lọc theo sao và đã/chưa trả lời.
 * Shop trả lời mỗi đánh giá một lần và sửa được câu trả lời; không sửa được nội dung của người mua.
 */
export default function SellerReviewsScreen() {
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [replied, setReplied] = useState<Replied>('');
  const [replying, setReplying] = useState<SellerReview | null>(null);
  const list = usePagedList<SellerReview>(
    [...SELLER_REVIEWS_KEY, 'list'],
    `${API.market}/shops/me/reviews`,
    { rating, replied: replied || undefined },
    { pageSize: 10 },
  );
  const summary = (list.data?.pages[0] as SellerReviewPage | undefined)?.summary;

  const header = (
    <View style={{ gap: 10 }}>
      <T variant="caption">Câu trả lời của shop hiện công khai dưới đánh giá.</T>
      <Row gap={8} wrap>
        <StatTile
          label="Sao trung bình"
          value={summary ? (summary.ratingAvg !== null ? summary.ratingAvg.toFixed(1) : 'Chưa có') : '…'}
        />
        <StatTile label="Số đánh giá" value={summary ? formatNumber(summary.ratingCount) : '…'} />
        <StatTile
          label="Chưa trả lời"
          value={summary ? formatNumber(summary.unreplied) : '…'}
          tone={summary?.unreplied ? 'primary' : undefined}
        />
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Mọi mức sao" active={!rating} onPress={() => setRating(undefined)} />
        {[5, 4, 3, 2, 1].map((n) => (
          <Chip
            key={n}
            label={`${n}★${summary ? ` (${summary.stars[String(n) as '1']})` : ''}`}
            active={rating === n}
            onPress={() => setRating(n)}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Đánh giá của shop' }} />
      <Tabs
        value={replied}
        onChange={setReplied}
        options={[
          { value: '', label: 'Tất cả' },
          { value: 'false', label: 'Chưa trả lời', count: summary?.unreplied || undefined },
          { value: 'true', label: 'Đã trả lời' },
        ]}
      />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: 12, gap: 10, flexGrow: 1 }}
          onEndReached={list.loadMore}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <EmptyState
              icon="chatbubbles-outline"
              title={summary?.ratingCount ? 'Không có đánh giá hợp bộ lọc' : 'Shop chưa có đánh giá'}
              description="Khi đơn hoàn tất, người mua có thể đánh giá sản phẩm; bạn sẽ nhận thông báo và trả lời tại đây."
            />
          }
          renderItem={({ item }) => <ReviewCard review={item} onReply={() => setReplying(item)} />}
        />
      )}
      <ReplySheet review={replying} onClose={() => setReplying(null)} />
    </View>
  );
}

function ReviewCard({ review: r, onReply }: { review: SellerReview; onReply: () => void }) {
  return (
    <Card style={{ gap: 8 }}>
      <Pressable onPress={() => router.push(`/product/${r.product.id}`)}>
        <Row gap={10}>
          <ProductThumb url={r.product.image} size={48} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={2} bold>
              {r.product.name}
            </T>
            {r.variantName ? <T variant="caption">{r.variantName}</T> : null}
          </View>
        </Row>
      </Pressable>
      <Row gap={8} wrap>
        <Stars value={r.rating} />
        <T bold>{r.buyerName}</T>
      </Row>
      <Row gap={4} wrap>
        <T variant="caption">
          {formatDateTime(r.createdAt)}
          {r.edited ? ' · Đã sửa' : ''} ·{' '}
        </T>
        <Pressable onPress={() => router.push(`/seller/orders/${r.shopOrderId}`)}>
          <T variant="caption" color={colors.primary}>
            Đơn {r.shopOrderCode}
          </T>
        </Pressable>
      </Row>
      {r.content ? <T>{r.content}</T> : <T variant="caption">Người mua chỉ chấm sao, không viết nhận xét.</T>}
      {r.images.length ? (
        <Row wrap gap={6}>
          {r.images.map((u) => (
            <Img key={u} uri={u} size={64} style={{ borderRadius: radius.md }} />
          ))}
        </Row>
      ) : null}
      {r.sellerReply ? (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: colors.warning,
            backgroundColor: colors.bg,
            padding: 10,
            borderRadius: radius.md,
            gap: 4,
          }}
        >
          <Row between>
            <T variant="caption" bold color={colors.primary} style={{ flex: 1 }}>
              Câu trả lời của shop{r.sellerRepliedAt ? ` · ${formatDateTime(r.sellerRepliedAt)}` : ''}
            </T>
            <Button small variant="ghost" icon="create-outline" title="Sửa" onPress={onReply} />
          </Row>
          <T>{r.sellerReply}</T>
        </View>
      ) : (
        <Button small icon="chatbox-ellipses-outline" title="Trả lời" onPress={onReply} />
      )}
    </Card>
  );
}

function ReplySheet({ review, onClose }: { review: SellerReview | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);
  if ((review?.id ?? null) !== lastId) {
    setLastId(review?.id ?? null);
    if (review) setContent(review.sellerReply ?? '');
  }
  const save = useMutation({
    mutationFn: () =>
      api<SellerReview>(`${API.market}/shops/me/reviews/${review!.id}/reply`, {
        method: 'PUT',
        body: { content: content.trim() },
      }),
    onSuccess: () => {
      notify(review?.sellerReply ? 'Đã sửa câu trả lời.' : 'Đã gửi câu trả lời.');
      void queryClient.invalidateQueries({ queryKey: SELLER_REVIEWS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['shopping', 'reviews'] });
      onClose();
    },
    onError: (e) => notify(errorMessage(e)),
  });
  const text = content.trim();
  return (
    <Sheet
      visible={!!review}
      onClose={() => !save.isPending && onClose()}
      title={review?.sellerReply ? 'Sửa câu trả lời' : 'Trả lời đánh giá'}
      footer={
        <Button
          title={review?.sellerReply ? 'Lưu câu trả lời' : 'Gửi trả lời'}
          disabled={!text}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      }
    >
      <View style={{ gap: 10 }}>
        <T variant="caption">Câu trả lời hiện công khai dưới đánh giá ở trang sản phẩm và trang shop.</T>
        {review ? (
          <View style={{ backgroundColor: colors.bg, padding: 10, borderRadius: radius.md, gap: 4 }}>
            <Row gap={8}>
              <Stars value={review.rating} />
              <T bold>{review.buyerName}</T>
            </Row>
            {review.content ? (
              <T muted numberOfLines={4}>
                {review.content}
              </T>
            ) : null}
          </View>
        ) : null}
        <Field
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={REPLY_MAX}
          editable={!save.isPending}
          placeholder="Cảm ơn bạn đã tin tưởng shop..."
          hint={`${content.length}/${REPLY_MAX}`}
        />
      </View>
    </Sheet>
  );
}
