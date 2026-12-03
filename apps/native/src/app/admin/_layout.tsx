import { Stack } from 'expo-router';
import { RequireAuth, RequirePermission } from '@/components/guards';
import { colors } from '@/theme';
import { stackScreenOptions } from '../_layout';

/** Khu quản trị: cần ít nhất một bộ quyền. Từng màn hình tự kiểm bộ quyền riêng (xem admin/menu.ts). */
export default function AdminLayout() {
  return (
    <RequireAuth>
      <RequirePermission>
        <Stack
          screenOptions={{
            ...stackScreenOptions,
            headerStyle: { backgroundColor: colors.admin },
            headerBackground: undefined,
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Quản trị' }} />
        </Stack>
      </RequirePermission>
    </RequireAuth>
  );
}
