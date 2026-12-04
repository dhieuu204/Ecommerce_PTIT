import { LIMITS } from '@/lib/limits';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  QtyStepper,
  Row,
  Screen,
  Section,
  SelectField,
  T,
} from '@/components/ui';
import { ReturnImagePicker, StatementBox, type PickedImage } from '@/features/account/after-sales';
import { ORDERS_KEY, RETURNS_KEY } from '@/features/account/keys';
import { useReasons } from '@/hooks/use-reasons';
import type { ReturnRequest } from '@/lib/after-sales-types';
import { API, api, ApiError } from '@/lib/api';
import { BANKS } from '@/lib/banks';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { Order } from '@/lib/order-types';
import { colors, radius } from '@/theme';

/**
 * Đơn mua › Trả hàng/Hoàn tiền (RET-01): chọn món và số lượng, lý do (chỉ lỗi hàng/shop), mô tả,
 * Ảnh bằng chứng (số ảnh theo LIMITS); đơn COD nhập thêm tài khoản nhận tiền hoàn
 */
/** Nhóm lý do trả hàng (giống apps/web/src/pages/account/return-request.tsx) */
const RETURN_KINDS = [
  { kind: 'ITEM', label: 'Hàng có vấn đề' },
  { kind: 'SHOP', label: 'Shop giao chưa đúng' },
] as const;

export default function ReturnRequestScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Trả hàng/Hoàn tiền' }} />
      <ReturnRequestForm />
    </RequireAuth>
  );
}

function ReturnRequestForm() {
  const { id: orderId, shopOrderId } = useLocalSearchParams<{ id: string; shopOrderId: string }>();
  const qc = useQueryClient();
  const order = useQuery({
    queryKey: [...ORDERS_KEY, 'detail', orderId],
    queryFn: () => api<Order>(`${API.market}/orders/${orderId}`),
  });
  // Mỗi lần mở màn một mã chống gửi lặp: bấm hai lần không tạo hai yêu cầu
  const [requestKey] = useState(() => Crypto.randomUUID());
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<string | null>(null);
  // Lý do do admin đặt (ADM-07, GET /reasons nhóm RETURN), chia lỗi của hàng / lỗi của shop
  const reasons = useReasons('RETURN');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  const [bank, setBank] = useState({ bankName: '', accountNumber: '', accountName: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = useMutation({
    mutationFn: () =>
      api<ReturnRequest>(`${API.market}/orders/${orderId}/shop-orders/${shopOrderId}/returns`, {
        method: 'POST',
        idempotencyKey: requestKey,
        body: {
          items: Object.entries(qty)
            .filter(([, n]) => n > 0)
            .map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
          reason,
          description: description.trim(),
          images: images.map((i) => i.key),
          ...(order.data?.paymentMethod === 'COD' ? { bankAccount: bank } : {}),
        },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ORDERS_KEY });
      void qc.invalidateQueries({ queryKey: RETURNS_KEY });
      notify('Đã gửi yêu cầu trả hàng, chờ shop trả lời.');
      router.replace(`/account/returns/${r.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      notify(e.message);
    },
  });

  if (order.isPending) return <Loading />;
  if (order.isError || !order.data)
    return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const o = order.data;
  const so = o.shopOrders.find((s) => s.id === shopOrderId);
  if (!so || !so.canRequestReturn) {
    return (
      <EmptyState
        icon="cube-outline"
        title="Đơn này không gửi yêu cầu trả hàng được"
        description="Chỉ gửi được khi đơn đã giao, còn trong hạn và chưa có yêu cầu nào (mỗi đơn của shop gửi một lần)."
        action={<Button title="Quay lại" variant="outline" onPress={() => router.back()} />}
      />
    );
  }

  const cod = o.paymentMethod === 'COD';
  const picked = Object.values(qty).filter((n) => n > 0).length;
  const valid =
    picked > 0 &&
    reason !== null &&
    description.trim().length >= 20 &&
    images.length > 0 &&
    (!cod ||
      (!!bank.bankName && /^\d{6,20}$/.test(bank.accountNumber) && !!bank.accountName.trim()));

  return (
    <Screen
      footer={
        <Row>
          <Button title="Quay lại" variant="secondary" onPress={() => router.back()} />
          <Button
            title="Gửi yêu cầu"
            flex
            disabled={!valid}
            loading={submit.isPending}
            onPress={() => {
              setErrors({});
              submit.mutate();
            }}
          />
        </Row>
      }
    >
      <Section>
        <T>
          Đơn {so.code} của <T bold>{so.shop.name}</T> · hạn gửi yêu cầu{' '}
          {formatDateTime(so.completeBefore)}
        </T>
        <T variant="caption">
          Sàn hoàn đúng số bạn đã trả cho món trả (sau voucher), không gồm phí vận chuyển. Shop chấp
          nhận thì GHN tới lấy hàng tận nhà, bạn không trả phí gửi trả. Tiền được hoàn sau khi shop
          nhận lại hàng. Mỗi đơn chỉ gửi yêu cầu một lần.
        </T>
      </Section>

      <Section title="1. Chọn sản phẩm cần trả">
        {so.items.map((it) => {
          const n = qty[it.id] ?? 0;
          return (
            <Pressable
              key={it.id}
              onPress={() => setQty((q) => ({ ...q, [it.id]: n > 0 ? 0 : it.quantity }))}
              style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
            >
              <Ionicons
                name={n > 0 ? 'checkbox' : 'square-outline'}
                size={22}
                color={n > 0 ? colors.primary : colors.muted}
              />
              <Img uri={it.image} size={48} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={2}>{it.productName}</T>
                <T variant="caption">
                  {it.variantName ? `${it.variantName} · ` : ''}
                  {formatMoney(it.price)} × {it.quantity}
                </T>
              </View>
              {n > 0 && it.quantity > 1 ? (
                <QtyStepper
                  value={n}
                  max={it.quantity}
                  onChange={(v) => setQty((q) => ({ ...q, [it.id]: v }))}
                />
              ) : null}
            </Pressable>
          );
        })}
        {errors.items ? (
          <T variant="caption" color={colors.danger}>
            {errors.items}
          </T>
        ) : null}
      </Section>

      <Section title="2. Lý do trả hàng">
        {reasons.isPending ? <Loading full={false} /> : null}
        {reasons.isError ? (
          <Button
            title="Tải lại danh sách lý do"
            variant="outline"
            small
            onPress={() => void reasons.refetch()}
          />
        ) : null}
        {RETURN_KINDS.map(({ kind, label }) => {
          const list = reasons.items.filter((r) => r.kind === kind);
          if (list.length === 0) return null;
          return (
            <View key={kind} style={{ gap: 6 }}>
              <T variant="caption">{label}</T>
              <Row wrap>
                {list.map((r) => (
                  <Chip
                    key={r.code}
                    label={r.label}
                    active={reason === r.code}
                    onPress={() => setReason(r.code)}
                  />
                ))}
              </Row>
            </View>
          );
        })}
        <T variant="caption">
          Sàn chỉ nhận trả hàng vì lỗi của hàng hoặc của shop, không nhận đổi ý.
        </T>
        <StatementBox
          label="Mô tả vấn đề"
          value={description}
          onChange={setDescription}
          min={20}
          placeholder="Ví dụ: màn hình bị sọc ngang ngay khi mở hộp, đã thử khởi động lại..."
        />
        {errors.description ? (
          <T variant="caption" color={colors.danger}>
            {errors.description}
          </T>
        ) : null}
      </Section>

      <Section title="3. Ảnh bằng chứng">
        <T variant="caption">
          1–{LIMITS.returnMaxImages} ảnh JPG, PNG hoặc WebP, mỗi ảnh tối đa{' '}
          {LIMITS.returnImageMaxMb} MB. Chỉ bạn, shop và quản trị viên hỗ trợ xem được.
        </T>
        <ReturnImagePicker value={images} onChange={setImages} disabled={submit.isPending} />
        {errors.images ? (
          <T variant="caption" color={colors.danger}>
            {errors.images}
          </T>
        ) : null}
      </Section>

      {cod ? (
        <Section title="4. Tài khoản nhận tiền hoàn">
          <T variant="caption">
            Đơn trả khi nhận hàng (COD) nên sàn chuyển khoản tiền hoàn vào tài khoản này.
          </T>
          <SelectField
            label="Ngân hàng"
            searchable
            placeholder="Chọn ngân hàng"
            value={bank.bankName || null}
            options={BANKS.map((b) => ({ value: b as string, label: b }))}
            onChange={(v) => setBank((b) => ({ ...b, bankName: v }))}
            error={errors['bankAccount.bankName']}
          />
          <Field
            label="Số tài khoản"
            keyboardType="number-pad"
            maxLength={20}
            value={bank.accountNumber}
            onChangeText={(v) => setBank((b) => ({ ...b, accountNumber: v.replace(/\D/g, '') }))}
            error={errors['bankAccount.accountNumber'] ?? errors.bankAccount}
          />
          <Field
            label="Tên chủ tài khoản"
            maxLength={100}
            autoCapitalize="characters"
            value={bank.accountName}
            onChangeText={(v) => setBank((b) => ({ ...b, accountName: v }))}
            error={errors['bankAccount.accountName']}
          />
        </Section>
      ) : null}
    </Screen>
  );
}
