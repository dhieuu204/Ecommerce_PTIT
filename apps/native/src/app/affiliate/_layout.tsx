import { Stack } from 'expo-router';
import { RequireActiveAffiliate, RequireAuth } from '@/components/guards';
import { stackScreenOptions } from '../_layout';

/** Khu Cộng tác viên (P7): cần đăng nhập và đã được duyệt (bị khóa vẫn vào xem được) */
export default function AffiliateLayout() {
  return (
    <RequireAuth>
      <RequireActiveAffiliate>
        <Stack screenOptions={stackScreenOptions}>
          <Stack.Screen name="index" options={{ title: 'Cộng tác viên' }} />
        </Stack>
      </RequireActiveAffiliate>
    </RequireAuth>
  );
}
