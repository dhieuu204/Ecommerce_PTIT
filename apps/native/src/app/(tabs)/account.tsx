import { useMyAffiliate } from '@/features/affiliate/hooks';
import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RequireAuth } from '@/components/guards';
import {
  Avatar,
  Button,
  confirm,
  CountBadge,
  GradientView,
  Ionicons,
  MenuGroup,
  Screen,
  SectionTitle,
  T,
  type IconName,
} from '@/components/ui';
import { useChatUnread } from '@/features/chat/hooks';
import { useUnreadNotifications } from '@/features/notifications/hooks';
import { useMyShop } from '@/hooks/use-my-shop';
import { logout, useCurrentUser, useSession } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { cardStyle, colors, radius, rowBetween, space, whiteAlpha } from '@/theme';

/** Lối tắt tới từng trạng thái đơn mua (mở sẵn tab tương ứng ở màn Đơn mua) */
const ORDER_SHORTCUTS: Array<{ icon: IconName; label: string; href: Href }> = [
  { icon: 'wallet-outline', label: 'Chờ thanh toán', href: '/account/orders?tab=UNPAID' },
  { icon: 'time-outline', label: 'Đang xử lý', href: '/account/orders?tab=PROCESSING' },
  { icon: 'cube-outline', label: 'Chờ giao hàng', href: '/account/orders?tab=TO_SHIP' },
  { icon: 'car-outline', label: 'Đang giao', href: '/account/orders?tab=SHIPPING' },
  { icon: 'star-outline', label: 'Đánh giá', href: '/account/reviews' },
];

/** Tab "Tôi": thông tin tài khoản, đơn mua, lối vào Kênh người bán và khu quản trị, các mục khác */
export default function AccountTab() {
  const session = useSession();
  if (session.status === 'guest') return <GuestView />;
  return (
    <RequireAuth>
      <AccountMenu />
    </RequireAuth>
  );
}

/** Phần đầu nền cam (tràn lên cả thanh trạng thái) */
function Header({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <GradientView
      style={{
        paddingTop: insets.top + space.lg,
        paddingHorizontal: space.lg,
        paddingBottom: 44,
      }}
    >
      {children}
    </GradientView>
  );
}

function GuestView() {
  return (
    <Screen padded={false}>
      <Header>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View
            style={{ borderWidth: 3, borderColor: whiteAlpha(0.6), borderRadius: radius.round }}
          >
            <Avatar name="?" size={72} />
          </View>
          <T variant="title" color={colors.onPrimary}>
            Chào bạn đến với {BRAND}
          </T>
          <T color={whiteAlpha(0.9)} center>
            Đăng nhập để xem đơn hàng, theo dõi shop và bán hàng.
          </T>
        </View>
      </Header>
      <View style={[cardStyle, { marginHorizontal: space.md, marginTop: -28, gap: space.sm }]}>
        <Button title="Đăng nhập" onPress={() => router.push('/login')} />
        <Button
          title="Tạo tài khoản mới"
          variant="outline"
          onPress={() => router.push('/register')}
        />
      </View>
    </Screen>
  );
}

function AccountMenu() {
  const user = useCurrentUser();
  const shop = useMyShop();
  const affiliate = useMyAffiliate();
  const chatUnread = useChatUnread();
  const notiUnread = useUnreadNotifications();
  if (!user) return null;
  const isAdmin = user.permissions.length > 0;
  const shopStatus = shop.data?.status;
  const hasShop = shopStatus === 'ACTIVE' || shopStatus === 'SUSPENDED';
  const affiliateStatus = affiliate.data?.status;
  const isAffiliate = affiliateStatus === 'ACTIVE' || affiliateStatus === 'SUSPENDED';
  const go = (href: Href) => () => router.push(href);

  return (
    <Screen
      padded={false}
      onRefresh={() => {
        void shop.refetch();
        void notiUnread.refetch();
      }}
      refreshing={shop.isRefetching}
    >
      <Header>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View
            style={{ borderWidth: 3, borderColor: whiteAlpha(0.6), borderRadius: radius.round }}
          >
            <Avatar name={user.fullName} size={60} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="title" color={colors.onPrimary} numberOfLines={1}>
              {user.fullName}
            </T>
            <T color={whiteAlpha(0.9)} numberOfLines={1}>
              {user.email}
            </T>
          </View>
          <HeaderIcon
            name="notifications-outline"
            badge={notiUnread.data ?? 0}
            onPress={go('/notifications')}
          />
          <HeaderIcon name="settings-outline" onPress={go('/account/profile')} />
        </View>
      </Header>

      <View style={{ paddingHorizontal: space.md, gap: space.md, marginTop: -28 }}>
        {/* Đơn mua và lối tắt theo trạng thái */}
        <View style={[cardStyle, { gap: space.md }]}>
          <Pressable onPress={go('/account/orders')} style={rowBetween}>
            <SectionTitle title="Đơn mua" />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T variant="caption">Xem tất cả</T>
              <Ionicons name="chevron-forward" size={14} color={colors.faint} />
            </View>
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {ORDER_SHORTCUTS.map((s) => (
              <Pressable
                key={s.label}
                onPress={go(s.href)}
                style={{ alignItems: 'center', gap: 6, flex: 1 }}
              >
                <Ionicons name={s.icon} size={26} color={colors.text} />
                <T variant="caption" center style={{ fontSize: 11 }}>
                  {s.label}
                </T>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Lối vào Kênh người bán và khu quản trị */}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <ZoneTile
            icon="storefront"
            title={hasShop ? 'Kênh người bán' : 'Mở shop'}
            subtitle={hasShop ? 'Sản phẩm, đơn, tài chính' : 'Đăng ký bán hàng'}
            color={colors.primary}
            soft={colors.primarySoft}
            badge={hasShop ? (chatUnread.data?.shop ?? 0) : 0}
            onPress={go(hasShop ? '/seller' : '/account/my-shop')}
          />
          {isAdmin ? (
            <ZoneTile
              icon="shield-checkmark"
              title="Quản trị"
              subtitle="Duyệt, đối soát, cấu hình"
              color={colors.admin}
              soft={colors.adminSoft}
              onPress={go('/admin')}
            />
          ) : null}
        </View>

        <MenuGroup
          items={[
            {
              icon: 'chatbubbles-outline',
              title: 'Tin nhắn',
              onPress: go('/chat'),
              badge: chatUnread.data?.buyer ?? 0,
            },
            {
              icon: 'sparkles-outline',
              title: 'Trợ lý AI tư vấn mua hàng',
              onPress: go('/assistant'),
            },
            {
              icon: 'return-down-back-outline',
              title: 'Trả hàng / hoàn tiền',
              onPress: go('/account/returns'),
            },
            { icon: 'ticket-outline', title: 'Kho voucher', onPress: go('/account/vouchers') },
            {
              icon: 'link-outline',
              title: 'Cộng tác viên',
              onPress: go(isAffiliate ? '/affiliate' : '/affiliate-apply'),
            },
            { icon: 'heart-outline', title: 'Sản phẩm yêu thích', onPress: go('/account/liked') },
            {
              icon: 'storefront-outline',
              title: 'Shop đang theo dõi',
              onPress: go('/account/followed-shops'),
            },
            {
              icon: 'flag-outline',
              title: 'Báo cáo vi phạm đã gửi',
              onPress: go('/account/violation-reports'),
            },
          ]}
        />
        <MenuGroup
          items={[
            { icon: 'person-outline', title: 'Hồ sơ', onPress: go('/account/profile') },
            { icon: 'location-outline', title: 'Sổ địa chỉ', onPress: go('/account/addresses') },
            { icon: 'key-outline', title: 'Đổi mật khẩu', onPress: go('/account/password') },
          ]}
        />
        <MenuGroup
          items={[
            {
              icon: 'log-out-outline',
              title: 'Đăng xuất',
              danger: true,
              onPress: () =>
                void (async () => {
                  if (
                    await confirm(
                      'Đăng xuất khỏi tài khoản?',
                      'Bạn cần đăng nhập lại để xem đơn hàng, giỏ hàng và tin nhắn.',
                      'Đăng xuất',
                      true,
                      'log-out-outline',
                    )
                  )
                    await logout();
                })(),
            },
          ]}
        />
        <T variant="caption" center style={{ marginBottom: space.sm }}>
          {BRAND} · Sàn đồ điện tử
        </T>
      </View>
    </Screen>
  );
}

/** Nút icon trắng trên phần đầu cam */
function HeaderIcon({
  name,
  onPress,
  badge,
}: {
  name: IconName;
  onPress: () => void;
  badge?: number;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ padding: 4 }}>
      <Ionicons name={name} size={24} color={colors.onPrimary} />
      {badge ? (
        <CountBadge count={badge} style={{ position: 'absolute', top: -2, right: -4 }} />
      ) : null}
    </Pressable>
  );
}

/** Ô lối vào một khu (Kênh người bán, Quản trị) */
function ZoneTile({
  icon,
  title,
  subtitle,
  color,
  soft,
  badge,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  color: string;
  soft: string;
  badge?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        cardStyle,
        { flex: 1, gap: 8, padding: space.md },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.round,
            backgroundColor: soft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={20} color={color} />
        </View>
        <CountBadge count={badge ?? 0} />
      </View>
      <View>
        <T bold>{title}</T>
        <T variant="caption" numberOfLines={1}>
          {subtitle}
        </T>
      </View>
    </Pressable>
  );
}
