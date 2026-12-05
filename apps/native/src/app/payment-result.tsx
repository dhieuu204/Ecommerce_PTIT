/**
 * Kết quả thanh toán (PAY-01): nhận tham số cổng trả về (cổng mô phỏng, cổng VNPay nhúng) hoặc chỉ mã đơn (rời
 * cổng giữa chừng), báo payment-service rồi hỏi trạng thái mỗi 2 giây tới khi rõ. Giống
 * apps/web/src/pages/checkout/payment-result.tsx.
 * Tham số: ?orderId= và/hoặc các tham số vnp_* (vnp_TxnRef...).
 */
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, ErrorState, InfoRow, Ionicons, notify, Screen, Section, T } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { openPayment, startPayment } from '@/features/shopping/payment';
import { API, api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import type { Order, OrderPayment } from '@/lib/order-types';
import { colors, space } from '@/theme';

/** Lần gần nhất còn chờ hoặc chưa rõ kết quả */
const waiting = (s: OrderPayment) =>
  s.lastAttempt?.status === 'PENDING' || s.lastAttempt?.status === 'UNKNOWN';

export default function PaymentResultScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const all: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (typeof v === 'string') all[k] = v;
  const ref = all.vnp_TxnRef ?? null;
  const orderIdParam = all.orderId ?? null;
  const vnpParams = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('vnp_')));

  // 1. Gửi tham số cổng về payment-service (một lần)
  const confirm = useQuery({
    queryKey: ['shopping', 'payment-return', ref],
    queryFn: () =>
      api<OrderPayment>(`${API.payment}/payments/return`, {
        method: 'POST',
        body: { params: vnpParams },
      }),
    enabled: !!ref,
    staleTime: Infinity,
    retry: false,
  });
  const orderId = confirm.data?.orderId ?? orderIdParam;

  // 2. Đọc trạng thái thanh toán; còn chờ thì hỏi lại mỗi 2 giây
  const status = useQuery({
    queryKey: ['shopping', 'order-payment', orderId],
    queryFn: () => api<OrderPayment>(`${API.payment}/orders/${orderId}/payment`),
    enabled: !!orderId && (!ref || confirm.isSuccess),
    initialData: confirm.data,
    refetchInterval: (q) =>
      q.state.data?.status === 'UNPAID' && waiting(q.state.data) ? 2000 : false,
  });
  // Đơn bên marketplace: biết đã qua kiểm tra chưa
  const order = useQuery({
    queryKey: ['shopping', 'order', orderId],
    queryFn: () => api<Order>(`${API.market}/orders/${orderId}`),
    enabled: !!orderId,
    refetchInterval: (q) =>
      status.data?.status === 'PAID' && q.state.data?.paymentStatus !== 'PAID' ? 1500 : false,
  });

  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    if (!orderId) return;
    setRetrying(true);
    try {
      const link = await startPayment(orderId);
      openPayment(link, orderId, true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Chưa mở được trang thanh toán.');
    } finally {
      setRetrying(false);
    }
  };

  const title = (
    <Stack.Screen options={{ title: 'Kết quả thanh toán', headerBackVisible: false }} />
  );

  if (!ref && !orderIdParam) {
    return (
      <Screen>
        {title}
        <ErrorState
          error={new Error('Thiếu thông tin giao dịch. Bạn xem trạng thái trong Đơn mua.')}
        />
        <Actions />
      </Screen>
    );
  }
  if (confirm.isError) {
    return (
      <Screen>
        {title}
        <ErrorState error={confirm.error} />
        <Actions />
      </Screen>
    );
  }
  const s = status.data;
  if (!s) {
    return (
      <Screen>
        {title}
        <Pending text="Đang xác nhận kết quả với cổng thanh toán…" />
      </Screen>
    );
  }
  const mock = s.gateway === 'MOCK';

  return (
    <Screen onRefresh={() => void status.refetch()} refreshing={status.isRefetching}>
      {title}
      {mock ? (
        <T variant="caption" center color={colors.warning}>
          CỔNG THANH TOÁN MÔ PHỎNG · KHÔNG CÓ TIỀN THẬT
        </T>
      ) : null}
      {s.status === 'PAID' ? (
        <>
          <Hero
            tone="success"
            title="Thanh toán thành công"
            text={
              order.data?.checkStatus === 'PENDING'
                ? 'Đơn giá trị lớn đang được sàn kiểm tra. Sau khi qua kiểm tra, shop sẽ xác nhận đơn.'
                : 'Shop sẽ xác nhận và chuẩn bị hàng cho bạn.'
            }
          />
          <Receipt payment={s} />
          <Actions orderId={s.orderId} />
        </>
      ) : s.status === 'EXPIRED' || s.status === 'CANCELLED' ? (
        <>
          <Hero
            tone="danger"
            title={s.status === 'EXPIRED' ? 'Đơn đã hết hạn thanh toán' : 'Đơn đã bị hủy'}
            text="Nếu tài khoản đã bị trừ tiền, sàn sẽ tự hoàn lại."
          />
          <Receipt payment={s} />
          <Actions orderId={s.orderId} />
        </>
      ) : waiting(s) ? (
        <>
          <Pending
            text={
              s.lastAttempt?.status === 'UNKNOWN'
                ? 'Cổng thanh toán chưa trả kết quả rõ ràng, hệ thống đang tra cứu. Bạn không cần thanh toán lại.'
                : 'Đang xác nhận kết quả với cổng thanh toán…'
            }
          />
          {!mock && s.lastAttempt?.status === 'PENDING' && s.lastAttempt.payUrl ? (
            <T variant="caption" center>
              Nếu bạn chưa thanh toán xong, bấm "Thanh toán lại" trong Đơn mua.
            </T>
          ) : null}
          <Actions orderId={s.orderId} />
        </>
      ) : (
        <>
          <Hero
            tone="danger"
            title="Thanh toán chưa thành công"
            text={`Đã thử ${s.attempts}/${s.maxAttempts} lần. Tiền chưa bị trừ thì bạn có thể thanh toán lại.`}
          />
          <Receipt payment={s} />
          <RetryBox payment={s} retrying={retrying} onRetry={retry} />
          <Actions orderId={s.orderId} />
        </>
      )}
    </Screen>
  );
}

function Hero({ tone, title, text }: { tone: 'success' | 'danger'; title: string; text: string }) {
  const ok = tone === 'success';
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
      <Ionicons
        name={ok ? 'checkmark-circle' : 'close-circle'}
        size={64}
        color={ok ? colors.success : colors.danger}
      />
      <T variant="title" center>
        {title}
      </T>
      <T muted center>
        {text}
      </T>
    </View>
  );
}

function Pending({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
      <ActivityIndicator size="large" color={colors.primary} />
      <T muted center>
        {text}
      </T>
    </View>
  );
}

function Receipt({ payment }: { payment: OrderPayment }) {
  return (
    <Section>
      <InfoRow label="Mã đơn" value={payment.orderCode} />
      <InfoRow label="Số tiền" value={formatMoney(payment.amount)} bold />
      <InfoRow label="Cổng thanh toán" value={payment.gateway === 'MOCK' ? 'Mô phỏng' : 'VNPay'} />
    </Section>
  );
}

function RetryBox({
  payment,
  retrying,
  onRetry,
}: {
  payment: OrderPayment;
  retrying: boolean;
  onRetry: () => void;
}) {
  const left = useCountdown(payment.payBefore);
  const canRetry = payment.attempts < payment.maxAttempts && left;
  if (!canRetry) {
    return (
      <T muted center>
        Đơn đã hết lượt hoặc hết hạn thanh toán và sẽ tự hủy. Bạn có thể đặt lại từ giỏ hàng.
      </T>
    );
  }
  return (
    <Section>
      <T center>
        Còn {payment.maxAttempts - payment.attempts} lượt · hết hạn sau {left}
      </T>
      <Button title="Thanh toán lại" loading={retrying} onPress={onRetry} />
    </Section>
  );
}

function Actions({ orderId }: { orderId?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      {orderId ? (
        <Button
          title="Xem đơn hàng"
          onPress={() =>
            router.replace({ pathname: '/account/orders/[id]', params: { id: orderId } })
          }
        />
      ) : (
        <Button title="Xem đơn mua" onPress={() => router.replace('/account/orders')} />
      )}
      <Button title="Tiếp tục mua sắm" variant="secondary" onPress={() => router.dismissTo('/')} />
    </View>
  );
}
