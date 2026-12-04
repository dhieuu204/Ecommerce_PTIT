/**
 * Điều chỉnh tồn và lịch sử tồn (INV-01), port từ apps/web/src/pages/seller/stock-dialogs.tsx.
 * Tồn sau điều chỉnh không được nhỏ hơn lượng đang giữ cho đơn (409 STOCK_BELOW_RESERVED).
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import {
  Button,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  notify,
  notifyError,
  Row,
  Sheet,
  T,
} from '@/components/ui';
import { API, ApiError, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { SellerProduct, SellerVariant, StockHistoryRow } from '@/lib/catalog-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { colors } from '@/theme';
import { actorLabel, variantLabel } from './labels';
import { NumberField, RadioRow } from './ui';
import {
  productPath,
  SELLER_PRODUCTS_KEY,
  sellerProductKey,
  stockHistoryKey,
  useSellerProduct,
} from './queries';

const REASON_MAX = 200;
const QUICK_REASONS = {
  in: ['Nhập thêm hàng', 'Hàng khách trả lại', 'Kiểm kho: thừa so với hệ thống'],
  out: ['Hàng lỗi, hỏng', 'Kiểm kho: thiếu so với hệ thống', 'Bán ngoài sàn'],
};

/** Tồn / đang giữ / còn bán của một biến thể */
function StockFigures({ variant }: { variant: SellerVariant }) {
  const tone =
    variant.available <= 0
      ? colors.danger
      : variant.available <= PRODUCT_LIMITS.lowStock
        ? colors.warning
        : colors.success;
  return (
    <T variant="caption">
      Tồn{' '}
      <T variant="caption" bold color={colors.text}>
        {variant.stock}
      </T>{' '}
      · Đang giữ{' '}
      <T variant="caption" bold color={colors.text}>
        {variant.reserved}
      </T>{' '}
      · Còn bán{' '}
      <T variant="caption" bold color={tone}>
        {variant.available}
      </T>
    </T>
  );
}

/** Hộp điều chỉnh tồn một biến thể: "Nhập thêm" hoặc "Giảm" kèm lý do bắt buộc */
export function StockAdjustSheet({
  productId,
  initialVariantId,
  onClose,
}: {
  productId: string | null;
  initialVariantId?: string | null;
  onClose: () => void;
}) {
  const product = useSellerProduct(productId);
  return (
    <Sheet visible={!!productId} onClose={onClose} title="Điều chỉnh tồn kho">
      {product.isPending ? (
        <Loading full={false} />
      ) : product.isError ? (
        <ErrorState error={product.error} onRetry={() => void product.refetch()} />
      ) : (
        <AdjustForm
          key={`${productId}-${initialVariantId ?? ''}`}
          product={product.data}
          initialVariantId={initialVariantId}
          onDone={onClose}
        />
      )}
    </Sheet>
  );
}

function AdjustForm({
  product,
  initialVariantId,
  onDone,
}: {
  product: SellerProduct;
  initialVariantId?: string | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const variants = product.variants;
  const [variantId, setVariantId] = useState(
    initialVariantId && variants.some((v) => v.id === initialVariantId)
      ? initialVariantId
      : (variants[0]?.id ?? ''),
  );
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [quantity, setQuantity] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ quantity?: string; reason?: string }>({});
  const [busy, setBusy] = useState(false);

  const variant = variants.find((v) => v.id === variantId);
  const change = quantity ? (mode === 'in' ? quantity : -quantity) : 0;
  const after = variant ? variant.stock + change : 0;

  async function submit() {
    if (!variant) return;
    const next: typeof errors = {};
    if (!quantity) next.quantity = 'Vui lòng nhập số lượng lớn hơn 0.';
    else if (mode === 'out' && after < variant.reserved)
      next.quantity =
        variant.reserved > 0
          ? `Chỉ giảm được tối đa ${variant.stock - variant.reserved} (đang giữ ${variant.reserved} cho đơn chưa thanh toán).`
          : `Chỉ giảm được tối đa ${variant.stock}.`;
    else if (after > PRODUCT_LIMITS.stockMax)
      next.quantity = `Tồn mỗi biến thể tối đa ${formatNumber(PRODUCT_LIMITS.stockMax)}.`;
    if (!reason.trim()) next.reason = 'Vui lòng nhập lý do.';
    else if (reason.trim().length > REASON_MAX) next.reason = `Lý do tối đa ${REASON_MAX} ký tự.`;
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const res = await api<{ variantId: string; stock: number; reserved: number }>(
        `${productPath(product.id)}/variants/${variant.id}/stock`,
        { method: 'POST', body: { change, reason: reason.trim() } },
      );
      queryClient.setQueryData<SellerProduct>(sellerProductKey(product.id), (old) =>
        old
          ? {
              ...old,
              variants: old.variants.map((v) =>
                v.id === res.variantId
                  ? {
                      ...v,
                      stock: res.stock,
                      reserved: res.reserved,
                      available: res.stock - res.reserved,
                    }
                  : v,
              ),
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY });
      void queryClient.invalidateQueries({ queryKey: stockHistoryKey(product.id) });
      notify(
        `${mode === 'in' ? 'Đã nhập thêm' : 'Đã giảm'} ${quantity} · ${variantLabel(variant)}: tồn còn ${res.stock}.`,
      );
      onDone();
    } catch (e) {
      if (
        e instanceof ApiError &&
        (e.code === 'STOCK_BELOW_RESERVED' || e.code === 'STOCK_TOO_LARGE')
      ) {
        setErrors({ quantity: e.message });
        void queryClient.invalidateQueries({ queryKey: sellerProductKey(product.id) });
      } else if (e instanceof ApiError && Object.keys(e.fields).length) {
        setErrors({ quantity: e.fields.change, reason: e.fields.reason });
      } else {
        notifyError(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <T muted numberOfLines={2}>
        {product.name}
      </T>
      {variants.length > 1 ? (
        <View style={{ gap: 6 }}>
          <T variant="label">Biến thể</T>
          {variants.map((v) => (
            <RadioRow
              key={v.id}
              selected={v.id === variantId}
              onPress={() => {
                setVariantId(v.id);
                setErrors({});
              }}
              title={variantLabel(v)}
              text={`Tồn ${v.stock} · Đang giữ ${v.reserved} · Còn bán ${v.available}`}
            />
          ))}
        </View>
      ) : variant ? (
        <StockFigures variant={variant} />
      ) : null}

      <Row gap={8}>
        <Button
          flex
          title="Nhập thêm"
          icon="add"
          variant={mode === 'in' ? 'primary' : 'secondary'}
          onPress={() => {
            setMode('in');
            setErrors({});
          }}
        />
        <Button
          flex
          title="Giảm"
          icon="remove"
          variant={mode === 'out' ? 'danger' : 'secondary'}
          onPress={() => {
            setMode('out');
            setErrors({});
          }}
        />
      </Row>

      <NumberField
        label={`Số lượng ${mode === 'in' ? 'nhập thêm' : 'giảm'} *`}
        value={quantity}
        maxDigits={6}
        placeholder="Ví dụ: 20"
        error={errors.quantity}
        onChange={(v) => {
          setQuantity(v);
          setErrors((e) => ({ ...e, quantity: undefined }));
        }}
      />
      {variant ? (
        <T muted>
          Tồn sau điều chỉnh:{' '}
          <T bold color={after < variant.reserved ? colors.danger : colors.primary}>
            {variant.stock} → {after}
          </T>
        </T>
      ) : null}

      <Field
        label="Lý do *"
        value={reason}
        maxLength={REASON_MAX}
        placeholder="Ví dụ: Nhập thêm lô tháng 10"
        error={errors.reason}
        onChangeText={(t) => {
          setReason(t);
          setErrors((x) => ({ ...x, reason: undefined }));
        }}
      />
      <Row wrap gap={6}>
        {QUICK_REASONS[mode].map((r) => (
          <Chip
            key={r}
            label={r}
            active={reason === r}
            onPress={() => {
              setReason(r);
              setErrors((x) => ({ ...x, reason: undefined }));
            }}
          />
        ))}
      </Row>

      <Button
        title={mode === 'in' ? 'Nhập thêm' : 'Giảm tồn'}
        variant={mode === 'out' ? 'danger' : 'primary'}
        loading={busy}
        disabled={!variant}
        onPress={submit}
      />
    </View>
  );
}

/** Hộp lịch sử tồn kho của một sản phẩm: lọc theo biến thể, mới nhất lên đầu, tải thêm */
export function StockHistorySheet({
  productId,
  onClose,
}: {
  productId: string | null;
  onClose: () => void;
}) {
  const product = useSellerProduct(productId);
  return (
    <Sheet visible={!!productId} onClose={onClose} title="Lịch sử tồn kho">
      {productId && product.data ? (
        <StockHistoryList productId={productId} variants={product.data.variants} />
      ) : product.isError ? (
        <ErrorState error={product.error} onRetry={() => void product.refetch()} />
      ) : (
        <Loading full={false} />
      )}
    </Sheet>
  );
}

/** Danh sách lịch sử tồn (dùng trong hộp và ở trang sửa sản phẩm) */
export function StockHistoryList({
  productId,
  variants,
}: {
  productId: string;
  variants: SellerVariant[];
}) {
  const me = useCurrentUser();
  const [variantId, setVariantId] = useState('');
  const list = usePagedList<StockHistoryRow>(
    [...stockHistoryKey(productId)],
    `${API.market}/shops/me/products/${productId}/stock-history`,
    { variantId },
    { pageSize: 10 },
  );
  return (
    <View style={{ gap: 10 }}>
      {variants.length > 1 ? (
        <Row wrap gap={6}>
          <Chip label="Mọi biến thể" active={!variantId} onPress={() => setVariantId('')} />
          {variants.map((v) => (
            <Chip
              key={v.id}
              label={variantLabel(v)}
              active={variantId === v.id}
              onPress={() => setVariantId(v.id)}
            />
          ))}
        </Row>
      ) : null}
      {list.isPending ? (
        <Loading full={false} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.items.length === 0 ? (
        <EmptyState icon="time-outline" title="Chưa có lịch sử tồn kho" />
      ) : (
        <View>
          {list.items.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <Divider /> : null}
              <View style={{ paddingVertical: 10, gap: 2 }}>
                <Row between>
                  <T bold numberOfLines={1} style={{ flex: 1 }}>
                    {variantLabel(r)}
                  </T>
                  <T bold color={r.change > 0 ? colors.success : colors.danger}>
                    {r.change > 0 ? `+${r.change}` : `−${Math.abs(r.change)}`}
                  </T>
                </Row>
                <T>{r.reason}</T>
                <T variant="caption">
                  {formatDateTime(r.createdAt)} · {actorLabel(r.createdBy, me?.id)} · Tồn sau{' '}
                  {r.stockAfter}
                </T>
              </View>
            </View>
          ))}
          {list.hasNextPage ? (
            <Button
              title="Xem thêm"
              variant="ghost"
              small
              loading={list.isFetchingNextPage}
              onPress={list.loadMore}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}
