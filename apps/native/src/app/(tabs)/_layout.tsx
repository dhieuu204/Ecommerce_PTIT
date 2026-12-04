import { Tabs } from 'expo-router';
import { Ionicons, type IconName } from '@/components/ui';
import { useUnreadNotifications } from '@/features/notifications/hooks';
import { colors, fontFiles } from '@/theme';
import { gradientHeaderBackground } from '../_layout';

const icon =
  (name: IconName, active: IconName) =>
  ({ color, focused }: { color: unknown; focused: boolean }) => (
    <Ionicons name={focused ? active : name} size={24} color={color as string} />
  );

/** 5 tab của khu mua hàng. Kênh người bán và quản trị mở từ tab "Tôi". */
export default function TabsLayout() {
  const unread = useUnreadNotifications().data ?? 0;
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontFamily: fontFiles.semibold, marginTop: 2 },
        tabBarStyle: { borderTopColor: colors.border, backgroundColor: colors.card, paddingTop: 4 },
        tabBarBadgeStyle: {
          backgroundColor: colors.accent,
          color: colors.onPrimary,
          fontSize: 10,
          fontFamily: fontFiles.bold,
        },
        headerTitleStyle: { fontSize: 17, fontFamily: fontFiles.bold, color: colors.onPrimary },
        headerTintColor: colors.onPrimary,
        headerBackground: gradientHeaderBackground,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Trang chủ',
          headerShown: false,
          tabBarIcon: icon('home-outline', 'home'),
        }}
      />
      <Tabs.Screen
        name="categories"
        options={{ title: 'Danh mục', tabBarIcon: icon('grid-outline', 'grid') }}
      />
      <Tabs.Screen
        name="cart"
        options={{ title: 'Giỏ hàng', tabBarIcon: icon('cart-outline', 'cart') }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Thông báo',
          tabBarIcon: icon('notifications-outline', 'notifications'),
          tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: 'Tôi', headerShown: false, tabBarIcon: icon('person-outline', 'person') }}
      />
    </Tabs>
  );
}
