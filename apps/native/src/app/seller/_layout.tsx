import { Stack } from 'expo-router';
import { RequireActiveShop, RequireAuth } from '@/components/guards';
import { stackScreenOptions } from '../_layout';

/** Kênh người bán: cần đăng nhập và có shop đang hoạt động (hoặc bị đình chỉ) */
export default function SellerLayout() {
  return (
    <RequireAuth>
      <RequireActiveShop>
        <Stack screenOptions={stackScreenOptions}>
          <Stack.Screen name="index" options={{ title: 'Kênh người bán' }} />
        </Stack>
      </RequireActiveShop>
    </RequireAuth>
  );
}
