import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ConfirmHost, GradientView } from '@/components/ui';
import { RealtimeConnector } from '@/features/chat/realtime';
import { PublicConfigLoader } from '@/hooks/use-public-config';
import { refreshSession } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { queryClient } from '@/lib/query';
import { colors, fontFiles } from '@/theme';

void SplashScreen.preventAutoHideAsync();

/** Nền gradient cam của thanh tiêu đề */
export const gradientHeaderBackground = () => <GradientView style={{ flex: 1 }} />;

/** Tiêu đề mặc định của các màn hình xếp chồng: nền gradient cam, chữ trắng */
export const stackScreenOptions = {
  headerTintColor: colors.onPrimary,
  headerTitleStyle: { fontSize: 17, fontFamily: fontFiles.bold, color: colors.onPrimary },
  headerBackground: gradientHeaderBackground,
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal' as const,
  contentStyle: { backgroundColor: colors.bg },
};

export default function RootLayout() {
  const session = useSession();
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // Mở app: khôi phục phiên bằng refresh token đã lưu
  useEffect(() => {
    void refreshSession();
  }, []);

  useEffect(() => {
    if (session.status !== 'loading' && fontsLoaded) void SplashScreen.hideAsync();
  }, [session.status, fontsLoaded]);

  // Đổi người đăng nhập (hoặc đăng xuất): bỏ dữ liệu của người trước và tải lại các màn đang mở.
  // Không dùng clear(): nó xóa cả truy vấn đang chờ của màn hình đang hiện, làm màn đó quay vòng mãi.
  const userId = session.status === 'user' ? session.user.id : null;
  const lastUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (session.status === 'loading') return;
    if (lastUser.current !== undefined && lastUser.current !== userId) {
      void queryClient.resetQueries();
    }
    lastUser.current = userId;
  }, [userId, session.status]);

  // Chưa nạp xong font thì giữ màn hình chờ (splash)
  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          {/* Socket.IO: thông báo và tin nhắn mới cập nhật ở mọi màn hình */}
          <RealtimeConnector />
          {/* Giới hạn nhập liệu (cỡ ảnh, số ảnh, giá...) lấy từ cấu hình của từng service */}
          <PublicConfigLoader />
          <Stack screenOptions={stackScreenOptions}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Trang chủ' }} />
            <Stack.Screen name="seller" options={{ headerShown: false }} />
            <Stack.Screen name="affiliate" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ title: 'Đăng nhập', presentation: 'modal' }} />
          </Stack>
          {/* Hộp xác nhận của confirm() (đăng xuất, xóa, hủy...) */}
          <ConfirmHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
