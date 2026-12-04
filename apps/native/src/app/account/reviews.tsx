import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Sheet,
  T,
  Tabs,
  TextInput,
} from '@/components/ui';
import { Stars } from '@/features/shopping/engagement';
import { API, api, ApiError, fileField } from '@/lib/api';
import { REVIEW_LIMITS, type MyReview, type PendingReviewItem } from '@/lib/engagement-types';
import { formatDate, formatDateTime } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import type { Page } from '@/lib/types';
import { blackAlpha, colors, radius } from '@/theme';

const MY_REVIEWS_KEY = ['account', 'reviews'] as const;
type Tab = 'PENDING' | 'DONE';
type ReviewTarget =
  { mode: 'create'; item: PendingReviewItem } | { mode: 'edit'; review: MyReview };

/** Số ngày còn lại tới hạn (làm tròn lên); 0 khi đã quá hạn */
const daysLeft = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
/** Câu báo hạn: "Còn 5 ngày (đến 30/10/2026)" */
const deadlineText = (iso: string) => {
  const d = daysLeft(iso);
  return d > 0 ? `Còn ${d} ngày (đến ${formatDate(iso)})` : 'Đã hết hạn';
};

/**
 * Tài khoản › Đánh giá của tôi (ENG-01): "Chờ đánh giá" (món của đơn đã hoàn tất, còn hạn) và "Đã đánh giá"
 * (sửa được một lần trong hạn, xem câu trả lời của shop).
 */
export default function MyReviewsScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Đánh giá của tôi' }} />
      <MyReviews />
    </RequireAuth>
  );
}

function MyReviews() {
  const [tab, setTab] = useState<Tab>('PENDING');
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const list = usePagedList<PendingReviewItem | MyReview>(
    [...MY_REVIEWS_KEY, 'list'],
    `${API.market}/me/reviews`,
    { state: tab },
    { pageSize: 10 },
  );
  // Số trên tab còn lại (tải nhẹ: 1 dòng)
  const otherTab: Tab = tab === 'PENDING' ? 'DONE' : 'PENDING';
  const other = useQuery({
    queryKey: [...MY_REVIEWS_KEY, otherTab, 'count'],
    queryFn: () =>
      api<Page<unknown>>(`${API.market}/me/reviews`, { query: { state: otherTab, pageSize: 1 } }),
  });
  const count = (t: Tab) => (t === tab ? list.total : other.data?.total) || undefined;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'PENDING', label: 'Chờ đánh giá', count: count('PENDING') },
          { value: 'DONE', label: 'Đã đánh giá', count: count('DONE') },
        ]}
      />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(it) =>
            'orderItemId' in it && tab === 'PENDING' ? it.orderItemId : (it as MyReview).id
          }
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
              Đánh giá các món của đơn đã hoàn tất, trong hạn kể từ lúc đơn hoàn tất. Mỗi đánh giá
              sửa được một lần.
            </T>
          }
          ListEmptyComponent={
            <EmptyState
              icon={tab === 'PENDING' ? 'cube-outline' : 'chatbox-outline'}
              title={
                tab === 'PENDING' ? 'Không có món nào chờ đánh giá' : 'Bạn chưa viết đánh giá nào'
              }
              description={
                tab === 'PENDING'
                  ? 'Khi đơn hoàn tất, các món trong đơn sẽ hiện ở đây để bạn đánh giá.'
                  : 'Đánh giá của bạn giúp người mua khác chọn hàng tốt hơn.'
              }
              action={
                <Button
                  title="Xem đơn mua"
                  variant="outline"
                  onPress={() => router.push('/account/orders')}
                />
              }
            />
          }
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          renderItem={({ item }) =>
            tab === 'PENDING' ? (
              <PendingRow
                item={item as PendingReviewItem}
                onReview={() => setTarget({ mode: 'create', item: item as PendingReviewItem })}
              />
            ) : (
              <DoneRow
                review={item as MyReview}
                onEdit={() => setTarget({ mode: 'edit', review: item as MyReview })}
              />
            )
          }
        />
      )}
      <ReviewFormSheet target={target} onClose={() => setTarget(null)} />
    </View>
  );
}

function ShopLine({
  shop,
  orderId,
  code,
}: {
  shop: { id: string; name: string };
  orderId: string;
  code: string;
}) {
  return (
    <Row gap={6}>
      <Pressable
        onPress={() => router.push(`/shop/${shop.id}`)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}
      >
        <Ionicons name="storefront-outline" size={14} color={colors.muted} />
        <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
          {shop.name}
        </T>
      </Pressable>
      <T muted>·</T>
      <Pressable onPress={() => router.push(`/account/orders/${orderId}`)}>
        <T variant="caption" color={colors.primary}>
          Đơn {code}
        </T>
      </Pressable>
    </Row>
  );
}

function PendingRow({ item, onReview }: { item: PendingReviewItem; onReview: () => void }) {
  const left = daysLeft(item.reviewBefore);
  return (
    <Card style={{ gap: 8 }}>
      <ShopLine shop={item.shop} orderId={item.orderId} code={item.shopOrderCode} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Img uri={item.image} size={60} style={{ borderRadius: radius.sm }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Pressable onPress={() => router.push(`/product/${item.productId}`)}>
            <T numberOfLines={2}>{item.productName}</T>
          </Pressable>
          <T variant="caption">
            {item.variantName ? `Phân loại: ${item.variantName} · ` : ''}×{item.quantity}
          </T>
          <T variant="caption" color={left <= 3 ? colors.warning : colors.muted}>
            Hoàn tất {formatDate(item.completedAt)} · {deadlineText(item.reviewBefore)}
          </T>
        </View>
      </Row>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button title="Đánh giá" small icon="star-outline" onPress={onReview} />
      </Row>
    </Card>
  );
}

function DoneRow({ review: r, onEdit }: { review: MyReview; onEdit: () => void }) {
  return (
    <Card style={{ gap: 8 }}>
      <ShopLine shop={r.shop} orderId={r.orderId} code={r.shopOrderCode} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Img uri={r.image} size={60} style={{ borderRadius: radius.sm }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Pressable onPress={() => router.push(`/product/${r.productId}`)}>
            <T numberOfLines={2}>{r.productName}</T>
          </Pressable>
          <Row gap={6}>
            <Stars value={r.rating} />
            <T variant="caption">
              {formatDateTime(r.createdAt)}
              {r.edited ? ' · Đã sửa' : ''}
            </T>
          </Row>
          {r.content ? <T>{r.content}</T> : null}
          {r.images.length > 0 ? (
            <Row wrap gap={6}>
              {r.images.map((u) => (
                <Img key={u} uri={u} size={56} style={{ borderRadius: radius.sm }} />
              ))}
            </Row>
          ) : null}
          {r.sellerReply ? (
            <View
              style={{ backgroundColor: colors.neutralSoft, borderRadius: radius.sm, padding: 8 }}
            >
              <T variant="label">Phản hồi của shop</T>
              <T>{r.sellerReply}</T>
            </View>
          ) : null}
        </View>
      </Row>
      {r.canEdit ? (
        <Row between>
          <T variant="caption">Sửa được một lần · {deadlineText(r.editBefore)}</T>
          <Button title="Sửa" variant="outline" small icon="create-outline" onPress={onEdit} />
        </Row>
      ) : (
        <T variant="caption">
          {r.edited ? 'Bạn đã dùng lượt sửa của đánh giá này.' : 'Đã hết hạn sửa đánh giá.'}
        </T>
      )}
    </Card>
  );
}

/**
 * Bảng viết hoặc sửa đánh giá (ENG-01): chọn sao, nội dung (được để trống), tối đa 5 ảnh, báo còn mấy ngày.
 * Sửa chỉ được một lần nên có câu nhắc trước khi gửi.
 */
function ReviewFormSheet({
  target,
  onClose,
}: {
  target: ReviewTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const latest = useRef(images);
  latest.current = images;

  useEffect(() => {
    if (!target) return;
    setError(null);
    if (target.mode === 'edit') {
      setRating(target.review.rating);
      setContent(target.review.content);
      setImages(target.review.images);
    } else {
      setRating(5);
      setContent('');
      setImages([]);
    }
  }, [target]);

  const save = useMutation({
    mutationFn: () => {
      const body = { rating, content: content.trim(), images };
      return target?.mode === 'edit'
        ? api<MyReview>(`${API.market}/me/reviews/${target.review.id}`, { method: 'PUT', body })
        : api<MyReview>(`${API.market}/me/reviews`, {
            method: 'POST',
            body: { ...body, orderItemId: target!.item.orderItemId },
          });
    },
    onSuccess: () => {
      notify(target?.mode === 'edit' ? 'Đã sửa đánh giá.' : 'Cảm ơn bạn đã đánh giá!');
      void qc.invalidateQueries({ queryKey: MY_REVIEWS_KEY });
      void qc.invalidateQueries({ queryKey: ['shopping', 'reviews'] });
      onClose();
    },
    onError: (e) => {
      setError(
        e instanceof ApiError ? (Object.values(e.fields)[0] ?? e.message) : 'Chưa gửi được.',
      );
      // Hết lượt hoặc hết hạn: danh sách đã cũ, tải lại
      if (e instanceof ApiError && e.status === 409)
        void qc.invalidateQueries({ queryKey: MY_REVIEWS_KEY });
    },
  });

  const max = REVIEW_LIMITS.maxImages;
  const pick = async () => {
    const room = max - latest.current.length;
    if (room <= 0) return;
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: room,
    });
    if (r.canceled) return;
    const list = r.assets.slice(0, room);
    if (r.assets.length > room) notify(`Tối đa ${max} ảnh.`);
    setUploading((n) => n + list.length);
    for (const a of list) {
      try {
        if (a.fileSize && a.fileSize > REVIEW_LIMITS.imageMaxMb * 1024 * 1024)
          throw new Error(`Ảnh lớn hơn ${REVIEW_LIMITS.imageMaxMb} MB.`);
        const form = new FormData();
        form.append('file', fileField(a));
        const { url } = await api<{ url: string }>(`${API.market}/uploads/review-image`, {
          method: 'POST',
          formData: form,
        });
        const next = [...latest.current, url];
        latest.current = next;
        setImages(next);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Chưa tải được ảnh.');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const info =
    target?.mode === 'edit'
      ? {
          name: target.review.productName,
          variant: target.review.variantName,
          image: target.review.image,
          deadline: target.review.editBefore,
        }
      : target
        ? {
            name: target.item.productName,
            variant: target.item.variantName,
            image: target.item.image,
            deadline: target.item.reviewBefore,
          }
        : null;
  const busy = save.isPending || uploading > 0;

  return (
    <Sheet
      visible={!!target}
      onClose={() => !save.isPending && onClose()}
      title={target?.mode === 'edit' ? 'Sửa đánh giá' : 'Đánh giá sản phẩm'}
      footer={
        <Row>
          <Button title="Để sau" variant="secondary" disabled={save.isPending} onPress={onClose} />
          <Button
            title={target?.mode === 'edit' ? 'Lưu thay đổi' : 'Gửi đánh giá'}
            flex
            disabled={busy || !rating}
            loading={save.isPending}
            onPress={() => save.mutate()}
          />
        </Row>
      }
    >
      <View style={{ gap: 12 }}>
        <T muted>
          {target?.mode === 'edit'
            ? 'Mỗi đánh giá chỉ sửa được một lần. Sau khi lưu, bạn không sửa thêm được nữa.'
            : 'Chia sẻ cảm nhận để giúp người mua khác. Đánh giá hiện ngay trên trang sản phẩm.'}
        </T>
        {info ? (
          <Row>
            <Img uri={info.image} size={48} style={{ borderRadius: radius.sm }} />
            <View style={{ flex: 1 }}>
              <T numberOfLines={2}>{info.name}</T>
              {info.variant ? <T variant="caption">Phân loại: {info.variant}</T> : null}
            </View>
          </Row>
        ) : null}
        <Row gap={6} style={{ justifyContent: 'center' }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} onPress={() => setRating(n)} hitSlop={6} disabled={save.isPending}>
              <Ionicons
                name={n <= rating ? 'star' : 'star-outline'}
                size={34}
                color={colors.star}
              />
            </Pressable>
          ))}
        </Row>
        <View style={{ gap: 4 }}>
          <Row between>
            <T variant="label">Nội dung</T>
            <T
              variant="caption"
              color={content.length > REVIEW_LIMITS.contentMax ? colors.danger : colors.muted}
            >
              {content.length}/{REVIEW_LIMITS.contentMax}
            </T>
          </Row>
          <TextInput
            value={content}
            onChangeText={setContent}
            multiline
            maxLength={REVIEW_LIMITS.contentMax}
            editable={!save.isPending}
            placeholder="Sản phẩm dùng thế nào, có đúng mô tả không, đóng gói ra sao... (không bắt buộc)"
            placeholderTextColor={colors.faint}
            style={{
              minHeight: 96,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radius.sm,
              padding: 10,
              textAlignVertical: 'top',
              color: colors.text,
            }}
          />
        </View>
        <T variant="label">
          Hình ảnh{' '}
          <T variant="caption">
            (tối đa {max} ảnh, mỗi ảnh ≤ {REVIEW_LIMITS.imageMaxMb} MB)
          </T>
        </T>
        <Row wrap gap={8}>
          {images.map((url) => (
            <View key={url}>
              <Img uri={url} size={64} style={{ borderRadius: radius.sm }} />
              <Pressable
                onPress={() => setImages(images.filter((u) => u !== url))}
                disabled={save.isPending}
                hitSlop={6}
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -6,
                  backgroundColor: blackAlpha(0.55),
                  borderRadius: radius.round,
                }}
              >
                <Ionicons name="close" size={16} color={colors.onPrimary} />
              </Pressable>
            </View>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <View
              key={`up-${i}`}
              style={{
                width: 64,
                height: 64,
                borderRadius: radius.sm,
                backgroundColor: colors.neutralSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ActivityIndicator color={colors.primary} />
            </View>
          ))}
          {images.length + uploading < max ? (
            <Pressable
              onPress={() => void pick()}
              disabled={save.isPending}
              style={{
                width: 64,
                height: 64,
                borderRadius: radius.sm,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="camera-outline" size={20} color={colors.muted} />
              <T variant="caption">Thêm ảnh</T>
            </Pressable>
          ) : null}
        </Row>
        {info ? (
          <T variant="caption">
            {target?.mode === 'edit' ? 'Hạn sửa: ' : 'Hạn đánh giá: '}
            {deadlineText(info.deadline)}
          </T>
        ) : null}
        {error ? <T color={colors.danger}>{error}</T> : null}
      </View>
    </Sheet>
  );
}
