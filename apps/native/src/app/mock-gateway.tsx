/**
 * Cổng thanh toán MÔ PHỎNG (khi payment-service chưa có khóa VNPay). Không có tiền thật; dùng để thử các tình
 * huống thành công, thất bại, mất tin báo. Giống apps/web/src/pages/checkout/mock-gateway.tsx.
 * Tham số: ?ref=<mã giao dịch>&orderId=
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';
import {
  ErrorState,
  Ionicons,
  Loading,
  notify,
  Screen,
  Section,
  T,
  type IconName,
} from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { queryParams } from '@/features/shopping/payment';
import { API, api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { colors, radius, space } from '@/theme';

interface MockInfo {
  ref: string;
  orderCode: string;
  amount: number;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
  payBefore: string;
}

type Result = 'SUCCESS' | 'FAILED' | 'PAID_NO_NOTICE';

const CHOICES: Array<{
  result: Result;
  icon: IconName;
  color: string;
  title: string;
  text: string;
}> = [
  {
    result: 'SUCCESS',
    icon: 'checkmark-circle-outline',
    color: colors.success,
    title: 'Thanh toán thành công',
    text: 'Như VNPay báo kết quả (IPN) về sàn ngay.',
  },
  {
    result: 'FAILED',
    icon: 'close-circle-outline',
    color: colors.danger,
    title: 'Thanh toán thất bại',
    text: 'Thẻ bị từ chối hoặc bạn bấm hủy. Được thử lại lần mới.',
  },
  {
    result: 'PAID_NO_NOTICE',
    icon: 'mail-unread-outline',
    color: colors.warning,
    title: 'Trả tiền nhưng mất tin báo',
    text: 'Ngân hàng đã trừ tiền nhưng IPN không tới; sàn phải tra cứu mới biết.',
  },
];

export default function MockGatewayScreen() {
  const { ref = '', orderId } = useLocalSearchParams<{ ref?: string; orderId?: string }>();
  const info = useQuery({
    queryKey: ['shopping', 'mock-gateway', ref],
    queryFn: () => api<MockInfo>(`${API.payment}/mock-gateway/payments/${encodeURIComponent(ref)}`),
    enabled: !!ref,
  });
  const complete = useMutation({
    mutationFn: (result: Result) =>
      api<{ returnUrl: string }>(
        `${API.payment}/mock-gateway/payments/${encodeURIComponent(ref)}`,
        {
          method: 'POST',
          body: { result },
        },
      ),
    // returnUrl là trang kết quả của web (/thanh-toan/ket-qua?vnp_TxnRef=...): chuyển tham số sang màn kết quả
    onSuccess: (r) =>
      router.replace({
        pathname: '/payment-result',
        params: { ...queryParams(r.returnUrl), ...(orderId ? { orderId } : {}) },
      }),
    onError: (e) => notify(e.message),
  });
  const left = useCountdown(info.data?.payBefore);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Thanh toán' }} />
      <View
        style={{ backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: space.sm }}
      >
        <T variant="caption" center color={colors.warning} bold>
          CỔNG THANH TOÁN MÔ PHỎNG · KHÔNG CÓ TIỀN THẬT
        </T>
      </View>
      {!ref || info.isError ? (
        <ErrorState error={info.error ?? new Error('Thiếu mã giao dịch.')} />
      ) : !info.data ? (
        <Loading full={false} />
      ) : (
        <>
          <Section>
            <T variant="caption">HK Shop · Thanh toán</T>
            <T style={{ fontSize: 26, fontWeight: '700' }} color={colors.primary}>
              {formatMoney(info.data.amount)}
            </T>
            <T variant="caption">
              Đơn {info.data.orderCode} · Mã giao dịch {info.data.ref}
            </T>
            {left ? <T variant="caption">Hết hạn sau {left}</T> : null}
          </Section>
          {info.data.status !== 'PENDING' ? (
            <T muted center>
              Lần thanh toán này đã có kết quả. Bạn quay lại Đơn mua để xem.
            </T>
          ) : (
            <View style={{ gap: space.sm }}>
              <T variant="label">Chọn kết quả muốn thử</T>
              {CHOICES.map((c) => (
                <Pressable
                  key={c.result}
                  disabled={complete.isPending}
                  onPress={() => complete.mutate(c.result)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    backgroundColor: colors.card,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: colors.border,
                    padding: space.md,
                    opacity: complete.isPending && complete.variables !== c.result ? 0.5 : 1,
                  }}
                >
                  {complete.isPending && complete.variables === c.result ? (
                    <ActivityIndicator color={c.color} />
                  ) : (
                    <Ionicons name={c.icon} size={26} color={c.color} />
                  )}
                  <View style={{ flex: 1 }}>
                    <T bold>{c.title}</T>
                    <T variant="caption">{c.text}</T>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      <T variant="caption" center>
        Điền VNPAY_TMN_CODE và VNPAY_HASH_SECRET vào services/payment-service/.env để dùng VNPay
        sandbox thật.
      </T>
    </Screen>
  );
}
