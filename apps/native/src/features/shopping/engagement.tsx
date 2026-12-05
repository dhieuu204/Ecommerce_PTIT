/**
 * Tương tác ở trang sản phẩm và trang shop: thả tim, theo dõi shop, đánh giá công khai, báo cáo vi phạm,
 * voucher của shop. Giống apps/web/src/components/reviews/*, moderation/report-button.tsx, catalog/voucher-ticket.tsx.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  Chip,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Section,
  Sheet,
  T,
} from '@/components/ui';
import { FOLLOWED_KEY, LIKED_KEY, MY_REPORTS_KEY } from '@/features/account/keys';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser, useSession } from '@/lib/auth';
import type { ProductDetail, PublicShop, Voucher } from '@/lib/catalog-types';
import type {
  FollowState,
  LikeState,
  PublicReview,
  PublicReviewPage,
} from '@/lib/engagement-types';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { useReasons } from '@/hooks/use-reasons';
import type { ReportTarget } from '@/lib/moderation-types';
import { colors, radius, space } from '@/theme';
import { formatRating, PRODUCT_KEY, productKey } from './catalog';
import { EvidenceImagePicker, type PickedImage } from '@/components/evidence-picker';
import { LIMITS } from '@/lib/limits';

/** Chưa đăng nhập thì sang màn đăng nhập; trả true khi đã đăng nhập */
export function useRequireLogin() {
  const session = useSession();
  return {
    userId: session.status === 'user' ? session.user.id : null,
    check: () => {
      if (session.status === 'loading') return false;
      if (session.status === 'guest') {
        router.push('/login');
        return false;
      }
      return true;
    },
  };
}

/** Sao: ★★★★☆ */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <Row gap={1}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={value >= i ? 'star' : value >= i - 0.5 ? 'star-half' : 'star-outline'}
          size={size}
          color={colors.star}
        />
      ))}
    </Row>
  );
}

// ----- Thả tim -----

/**
 * Nút Yêu thích của trang sản phẩm. `product` tải theo người xem (productKey có mã người dùng) nên `liked` đã
 * đúng người; bấm xong thì ghi trạng thái mới vào mọi bản chi tiết sản phẩm này trong cache.
 */
export function LikeButton({ product }: { product: ProductDetail }) {
  const { userId, check } = useRequireLogin();
  const qc = useQueryClient();
  const state: LikeState = { liked: userId ? product.liked : false, likeCount: product.likeCount };
  const toggle = useMutation({
    mutationFn: (like: boolean) =>
      api<LikeState>(`${API.market}/products/${product.id}/like`, {
        method: like ? 'PUT' : 'DELETE',
      }),
    onSuccess: (next) => {
      // Số lượt thích đúng cho mọi bản nhớ của sản phẩm; "đã thích" chỉ ghi vào bản của người đang đăng nhập
      qc.setQueriesData<ProductDetail>({ queryKey: [...PRODUCT_KEY, product.id] }, (old) =>
        old ? { ...old, likeCount: next.likeCount } : old,
      );
      qc.setQueryData<ProductDetail>(productKey(product.id, userId), (old) =>
        old ? { ...old, ...next } : old,
      );
      void qc.invalidateQueries({ queryKey: LIKED_KEY });
      notify(next.liked ? 'Đã thêm vào Sản phẩm yêu thích.' : 'Đã bỏ khỏi yêu thích.');
    },
    onError: (e) => notify(e.message),
  });
  return (
    <Pressable
      disabled={toggle.isPending}
      onPress={() => check() && toggle.mutate(!state.liked)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        borderWidth: 1,
        borderColor: state.liked ? colors.primary : colors.border,
        backgroundColor: state.liked ? colors.primarySoft : colors.card,
        borderRadius: radius.md,
        paddingHorizontal: 10,
        paddingVertical: 6,
      }}
    >
      <Ionicons
        name={state.liked ? 'heart' : 'heart-outline'}
        size={16}
        color={state.liked ? colors.primary : colors.muted}
      />
      <T style={{ fontSize: 13 }} color={state.liked ? colors.primary : undefined}>
        {state.liked ? 'Đã thích' : 'Yêu thích'}
        {state.likeCount > 0 ? ` (${formatNumber(state.likeCount)})` : ''}
      </T>
    </Pressable>
  );
}

// ----- Theo dõi shop -----

/**
 * Trạng thái theo dõi shop của người xem và nút Theo dõi / Đang theo dõi. Shop của chính mình thì không có nút
 * (máy chủ trả 409 OWN_SHOP).
 */
export function useShopFollow(shop: PublicShop) {
  const { userId, check } = useRequireLogin();
  const qc = useQueryClient();
  const key = ['shopping', 'shop-follow', shop.id, userId];
  const viewer = useQuery({
    queryKey: key,
    queryFn: () => api<PublicShop>(`${API.market}/shops/${shop.id}`),
    enabled: !!userId,
    staleTime: 0,
  });
  const current = viewer.data ?? shop;
  const state: FollowState = {
    following: userId ? current.following : false,
    followerCount: current.followerCount,
  };
  const toggle = useMutation({
    mutationFn: (follow: boolean) =>
      api<FollowState>(`${API.market}/shops/${shop.id}/follow`, {
        method: follow ? 'PUT' : 'DELETE',
      }),
    onSuccess: (next) => {
      qc.setQueryData<PublicShop>(key, (old) => (old ? { ...old, ...next } : old));
      void qc.invalidateQueries({ queryKey: FOLLOWED_KEY });
      notify(next.following ? `Đã theo dõi ${shop.name}.` : 'Đã bỏ theo dõi shop.');
    },
    onError: (e) => notify(e.message),
  });
  const myShop = useMyShop();
  const isOwner = myShop.data?.shop?.id === shop.id;
  const button = isOwner ? null : (
    <Button
      small
      title={state.following ? 'Đang theo dõi' : 'Theo dõi'}
      icon={state.following ? 'checkmark' : 'add'}
      variant={state.following ? 'secondary' : 'primary'}
      loading={toggle.isPending}
      onPress={() => check() && toggle.mutate(!state.following)}
    />
  );
  return { followerCount: state.followerCount, button };
}

// ----- Đánh giá công khai -----

type ReviewFilter = { rating?: number; withImages?: boolean };
const REVIEW_PAGE = 5;

/** Đánh giá của sản phẩm hoặc của shop: sao trung bình, lọc theo sao/có ảnh, danh sách và "Xem thêm" */
export function ReviewsSection({ source, id }: { source: 'product' | 'shop'; id: string }) {
  const [filter, setFilter] = useState<ReviewFilter>({});
  const [limit, setLimit] = useState(REVIEW_PAGE);
  const list = useQuery({
    queryKey: ['shopping', 'reviews', source, id, filter, limit],
    queryFn: () =>
      api<PublicReviewPage>(
        `${API.market}/${source === 'product' ? 'products' : 'shops'}/${id}/reviews`,
        {
          query: {
            rating: filter.rating,
            withImages: filter.withImages ? 'true' : undefined,
            page: 1,
            pageSize: limit,
          },
        },
      ),
    placeholderData: keepPreviousData,
  });
  const choose = (f: ReviewFilter) => {
    setFilter(f);
    setLimit(REVIEW_PAGE);
  };
  const summary = list.data?.summary;

  return (
    <Section title={source === 'product' ? 'Đánh giá sản phẩm' : 'Đánh giá của shop'}>
      {list.isPending ? (
        <Loading full={false} />
      ) : list.isError ? (
        <T muted>{list.error.message}</T>
      ) : !summary || summary.ratingCount === 0 ? (
        <T muted>
          {source === 'product'
            ? 'Chưa có đánh giá. Người mua nhận hàng xong sẽ đánh giá sản phẩm tại đây.'
            : 'Chưa có đánh giá. Đánh giá các sản phẩm của shop sẽ hiện tại đây.'}
        </T>
      ) : (
        <View style={{ gap: space.md }}>
          <Row gap={space.md}>
            <T style={{ fontSize: 28, fontWeight: '700' }} color={colors.primary}>
              {formatRating(summary.ratingAvg ?? 0)}
            </T>
            <View style={{ gap: 2 }}>
              <Stars value={summary.ratingAvg ?? 0} size={16} />
              <T variant="caption">{formatNumber(summary.ratingCount)} đánh giá</T>
            </View>
          </Row>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            <Chip
              label="Tất cả"
              active={!filter.rating && !filter.withImages}
              onPress={() => choose({})}
            />
            {[5, 4, 3, 2, 1].map((s) => (
              <Chip
                key={s}
                label={`${s} sao (${summary.stars[String(s) as '1'] ?? 0})`}
                active={filter.rating === s}
                onPress={() => choose({ rating: s })}
              />
            ))}
            <Chip
              label={`Có ảnh (${summary.withImages})`}
              active={!!filter.withImages}
              onPress={() => choose({ withImages: true })}
            />
          </ScrollView>
          {list.data.items.length === 0 ? (
            <T muted>Chưa có đánh giá nào hợp bộ lọc này.</T>
          ) : (
            list.data.items.map((r) => (
              <ReviewItem key={r.id} review={r} showProduct={source === 'shop'} />
            ))
          )}
          {list.data.total > list.data.items.length ? (
            <Button
              title="Xem thêm đánh giá"
              variant="secondary"
              small
              loading={list.isFetching}
              onPress={() => setLimit((n) => n + REVIEW_PAGE * 2)}
            />
          ) : null}
        </View>
      )}
    </Section>
  );
}

function ReviewItem({ review: r, showProduct }: { review: PublicReview; showProduct: boolean }) {
  return (
    <View
      style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}
    >
      <Row between>
        <T bold>{r.buyerName}</T>
        <T variant="caption">
          {formatDate(r.createdAt)}
          {r.edited ? ' · đã sửa' : ''}
        </T>
      </Row>
      <Stars value={r.rating} size={12} />
      {r.variantName ? <T variant="caption">Phân loại: {r.variantName}</T> : null}
      {showProduct && r.product ? (
        <Pressable
          onPress={() => router.push({ pathname: '/product/[id]', params: { id: r.product!.id } })}
        >
          <T variant="caption" color={colors.info}>
            {r.product.name}
          </T>
        </Pressable>
      ) : null}
      {r.content ? <T>{r.content}</T> : null}
      {r.images.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {r.images.map((u) => (
            <Img key={u} uri={u} size={72} />
          ))}
        </ScrollView>
      ) : null}
      {r.sellerReply ? (
        <View style={{ backgroundColor: colors.bg, padding: space.sm, borderRadius: radius.sm }}>
          <T variant="label">Phản hồi của shop</T>
          <T>{r.sellerReply}</T>
        </View>
      ) : null}
    </View>
  );
}

// ----- Voucher của shop -----

/** "Giảm 500.000đ" hoặc "Giảm 10% tối đa 300.000đ" */
export function voucherDiscountText(v: Pick<Voucher, 'discountType' | 'value' | 'maxDiscount'>) {
  if (v.discountType === 'PERCENT') {
    return `Giảm ${v.value}%${v.maxDiscount ? ` tối đa ${formatMoney(v.maxDiscount)}` : ''}`;
  }
  return `Giảm ${formatMoney(v.value)}`;
}

/** Voucher đang chạy của shop (cuộn ngang); bấm "Lưu" là chép mã để dán khi thanh toán */
export function ShopVouchers({ shopId }: { shopId: string }) {
  const q = useQuery({
    queryKey: ['shopping', 'shop-vouchers', shopId],
    queryFn: () => api<Voucher[]>(`${API.market}/shops/${shopId}/vouchers`),
  });
  const items = q.data ?? [];
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">Voucher của shop</T>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {items.map((v) => (
          <View
            key={v.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              borderWidth: 1,
              borderColor: colors.primary,
              borderStyle: 'dashed',
              backgroundColor: colors.primarySoft,
              borderRadius: radius.md,
              padding: space.sm,
            }}
          >
            <View>
              <T bold color={colors.primary}>
                {voucherDiscountText(v)}
              </T>
              <T variant="caption">
                Đơn từ {formatMoney(v.minOrder)} · HSD {formatDate(v.endAt)}
              </T>
            </View>
            <Button
              small
              title="Lưu"
              onPress={async () => {
                try {
                  await Clipboard.setStringAsync(v.code);
                  notify(`Đã lưu mã ${v.code}. Dùng khi thanh toán đơn của shop.`);
                } catch {
                  notify(`Không lưu được. Mã voucher là ${v.code}.`);
                }
              }}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

// ----- Báo cáo vi phạm -----

const NOTE_MIN = 10;
const NOTE_MAX = 1000;

/** Nút "Báo cáo" nhỏ (cờ). Hàng/shop của chính mình thì không hiện. */
export function ReportButton({
  targetType,
  targetId,
  shopId,
}: {
  targetType: ReportTarget;
  targetId: string;
  shopId: string;
}) {
  const user = useCurrentUser();
  const myShop = useMyShop();
  const { check } = useRequireLogin();
  const [open, setOpen] = useState(false);
  if (user && myShop.data?.shop?.id === shopId) return null;
  return (
    <>
      <Pressable onPress={() => check() && setOpen(true)} hitSlop={6}>
        <Row gap={4}>
          <Ionicons name="flag-outline" size={14} color={colors.muted} />
          <T variant="caption">Báo cáo</T>
        </Row>
      </Pressable>
      {user ? (
        <ReportSheet
          visible={open}
          onClose={() => setOpen(false)}
          targetType={targetType}
          targetId={targetId}
        />
      ) : null}
    </>
  );
}

function ReportSheet({
  visible,
  onClose,
  targetType,
  targetId,
}: {
  visible: boolean;
  onClose: () => void;
  targetType: ReportTarget;
  targetId: string;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<string | null>(null);
  // Lý do do admin đặt (ADM-07, GET /reasons nhóm REPORT)
  const reasons = useReasons('REPORT');
  const [note, setNote] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Một mã chống gửi lặp cho mỗi lần mở: bấm Gửi hai lần không tạo hai báo cáo
  const keyRef = useRef(Crypto.randomUUID());
  const what = targetType === 'SHOP' ? 'shop' : 'sản phẩm';

  const close = () => {
    if (busy) return;
    setReason(null);
    setNote('');
    setImages([]);
    setError(null);
    setDone(false);
    keyRef.current = Crypto.randomUUID();
    onClose();
  };

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${API.approval}/reports`, {
        method: 'POST',
        idempotencyKey: keyRef.current,
        body: { targetType, targetId, reason, note: note.trim(), images: images.map((i) => i.key) },
      });
      void qc.invalidateQueries({ queryKey: MY_REPORTS_KEY });
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ALREADY_REPORTED') {
        notify('Bạn đã báo cáo, đang chờ xử lý.');
        setBusy(false);
        close();
        return;
      }
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        setError(Object.values(e.fields)[0] ?? e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Có lỗi xảy ra, bạn thử lại.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={done ? 'Đã gửi báo cáo' : `Báo cáo ${what} vi phạm`}
      footer={
        done ? (
          <Row>
            <Button title="Đóng" variant="secondary" flex onPress={close} />
            <Button
              title="Xem báo cáo của tôi"
              flex
              onPress={() => {
                close();
                router.push('/account/violation-reports');
              }}
            />
          </Row>
        ) : (
          <Button
            title="Gửi báo cáo"
            loading={busy}
            disabled={!reason || note.trim().length < NOTE_MIN}
            onPress={submit}
          />
        )
      }
    >
      {done ? (
        <T>
          Cảm ơn bạn. Bộ phận kiểm duyệt của sàn sẽ xem xét và xử lý. Bạn theo dõi kết quả ở trang
          Báo cáo vi phạm của tôi.
        </T>
      ) : (
        <View style={{ gap: space.md }}>
          <View style={{ gap: 6 }}>
            {reasons.isPending ? <Loading full={false} /> : null}
            {reasons.isError ? (
              <Button
                title="Tải lại danh sách lý do"
                variant="outline"
                small
                onPress={() => void reasons.refetch()}
              />
            ) : null}
            {reasons.items.map((r) => (
              <Pressable
                key={r.code}
                onPress={() => setReason(r.code)}
                style={{
                  borderWidth: 1,
                  borderColor: reason === r.code ? colors.primary : colors.border,
                  backgroundColor: reason === r.code ? colors.primarySoft : colors.card,
                  borderRadius: radius.md,
                  padding: space.sm,
                }}
              >
                <T bold={reason === r.code}>{r.label}</T>
                {r.hint ? <T variant="caption">{r.hint}</T> : null}
              </Pressable>
            ))}
          </View>
          <Field
            label="Mô tả vi phạm"
            placeholder={`Mô tả rõ vi phạm (ít nhất ${NOTE_MIN} ký tự)`}
            value={note}
            onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
            multiline
            hint={`${note.trim().length}/${NOTE_MAX}`}
          />
          <View style={{ gap: 6 }}>
            <T variant="label">
              Ảnh bằng chứng (không bắt buộc, tối đa {LIMITS.reportMaxImages} ảnh)
            </T>
            <EvidenceImagePicker
              value={images}
              onChange={setImages}
              uploadPath={`${API.market}/uploads/report-image`}
              max={LIMITS.reportMaxImages}
              maxMb={LIMITS.reportImageMaxMb}
              disabled={busy}
            />
          </View>
          {error ? <T color={colors.danger}>{error}</T> : null}
        </View>
      )}
    </Sheet>
  );
}
