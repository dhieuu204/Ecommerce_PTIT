/**
 * Cổng VNPay nhúng trong app (PAY-01). Trang thanh toán của VNPay hiện ngay trong màn hình này thay vì trình duyệt
 * rời, để app thấy lúc VNPay đưa người mua về trang kết quả của web (…/thanh-toan/ket-qua?vnp_...). Bắt được thì
 * không mở trang web đó (nó cần phiên đăng nhập web) mà chuyển tham số sang /payment-result; màn đó báo
 * payment-service bằng phiên của app, payment-service kiểm chữ ký và tra cứu VNPay rồi mới ghi đã trả.
 * Rời giữa chừng (nút đóng, nút quay lại của Android) thì sang /payment-result chỉ với mã đơn để hỏi trạng thái.
 * Tham số: ?url=<payUrl>&orderId=
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { Button, ErrorState, IconButton, Screen, T } from '@/components/ui';
import { gatewayReturn } from '@/features/shopping/payment';
import { colors, space } from '@/theme';

export default function VnpayGatewayScreen() {
  const { url = '', orderId } = useLocalSearchParams<{ url?: string; orderId?: string }>();
  const left = useRef(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  /** Rời cổng đúng một lần: có tham số VNPay thì kèm theo, không thì chỉ mã đơn */
  const leave = useCallback(
    (params: Record<string, string> = {}) => {
      if (left.current) return;
      left.current = true;
      router.replace({
        pathname: '/payment-result',
        params: { ...params, ...(orderId ? { orderId } : {}) },
      });
    },
    [orderId],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  const onRequest = (req: ShouldStartLoadRequest) => {
    if (req.isTopFrame === false) return true;
    const back = gatewayReturn(req.url);
    if (!back) return true;
    leave(back);
    return false;
  };

  return (
    <Screen scroll={false} padded={false}>
      <Stack.Screen
        options={{
          title: 'Thanh toán VNPay',
          headerBackVisible: false,
          gestureEnabled: false,
          headerLeft: () => (
            <IconButton name="close" color={colors.onPrimary} onPress={() => leave()} />
          ),
        }}
      />
      {/sandbox/i.test(url) ? (
        <View style={{ backgroundColor: colors.warningSoft, padding: space.sm }}>
          <T variant="caption" center color={colors.warning} bold>
            VNPAY SANDBOX · MÔI TRƯỜNG THỬ, KHÔNG CÓ TIỀN THẬT
          </T>
        </View>
      ) : null}
      {!url ? (
        <ErrorState error={new Error('Thiếu đường dẫn thanh toán.')} />
      ) : failed ? (
        <View style={{ flex: 1, justifyContent: 'center', padding: space.lg, gap: space.md }}>
          <T center>Chưa mở được trang VNPay. Bạn kiểm tra mạng rồi thử lại.</T>
          <Button
            title="Tải lại"
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          />
          <Button title="Xem trạng thái đơn" variant="outline" onPress={() => leave()} />
        </View>
      ) : (
        <WebView
          key={attempt}
          source={{ uri: url }}
          // Đường dẫn không phải web (mở app ngân hàng, ví) thư viện tự giao cho hệ điều hành
          originWhitelist={['http://*', 'https://*', 'about:*']}
          onShouldStartLoadWithRequest={onRequest}
          // Dự phòng: có nền tảng không hỏi trước khi chuyển hướng
          onNavigationStateChange={(nav) => {
            const back = gatewayReturn(nav.url);
            if (back) leave(back);
          }}
          onError={() => setFailed(true)}
          setSupportMultipleWindows={false}
          domStorageEnabled
          startInLoadingState
          renderLoading={() => (
            <View
              style={{
                position: 'absolute',
                inset: 0,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.bg,
              }}
            >
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        />
      )}
    </Screen>
  );
}
