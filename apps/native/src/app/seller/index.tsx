import { useQuery } from '@tanstack/react-query';
import { router, Stack, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import {
  Badge,
  CountBadge,
  ErrorState,
  GradientView,
  Img,
  Ionicons,
  Loading,
  Screen,
  SectionTitle,
  T,
  type IconName,
} from '@/components/ui';
import { useChatUnread } from '@/features/chat/hooks';
import { SalesOverview, ShopStats, TodoList, VacationBanner } from '@/features/seller/overview';
import { SELLER_WALLET_KEY } from '@/features/seller/queries';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api } from '@/lib/api';
import type { Wallet } from '@/lib/finance-types';
import type { ShopOverview } from '@/lib/report-types';
import { cardStyle, colors, radius, space, whiteAlpha } from '@/theme';

/** Các chức năng của Kênh người bán, xếp thành lưới */
const TOOLS: Array<{ icon: IconName; title: string; href: Href }> = [
  { icon: 'cube-outline', title: 'Sản phẩm', href: '/seller/products' },
  { icon: 'receipt-outline', title: 'Đơn hàng', href: '/seller/orders' },
  { icon: 'return-down-back-outline', title: 'Trả hàng', href: '/seller/returns' },
  { icon: 'pricetags-outline', title: 'Voucher', href: '/seller/vouchers' },
  { icon: 'link-outline', title: 'Tiếp thị liên kết', href: '/seller/affiliate' },
  { icon: 'star-outline', title: 'Đánh giá', href: '/seller/reviews' },
  { icon: 'chatbubbles-outline', title: 'Tin nhắn', href: '/seller/chat' },
  { icon: 'wallet-outline', title: 'Tài chính', href: '/seller/finance' },
  { icon: 'bar-chart-outline', title: 'Báo cáo', href: '/seller/reports' },
  { icon: 'storefront-outline', title: 'Hồ sơ shop', href: '/seller/shop-profile' },
  { icon: 'grid-outline', title: 'Trang shop', href: '/seller/shop-page' },
  { icon: 'flash-outline', title: 'Flash Sale', href: '/seller/flash-sales' },
  { icon: 'settings-outline', title: 'Cài đặt bán hàng', href: '/seller/sales-settings' },
];

/** Trang đầu Kênh người bán: thẻ shop, tổng quan (việc đang chờ, doanh số), lưới chức năng */
export default function SellerHome() {
  const shop = useMyShop();
  const chat = useChatUnread();
  const overview = useQuery({
    queryKey: ['seller', 'overview'],
    queryFn: () => api<ShopOverview>(`${API.market}/shops/me/reports/overview`),
    refetchInterval: 60_000,
  });
  const wallet = useQuery({
    queryKey: [...SELLER_WALLET_KEY, 'balance'],
    queryFn: () => api<Wallet>(`${API.payment}/shops/me/wallet`),
  });
  const s = shop.data?.shop;
  const suspended = shop.data?.status === 'SUSPENDED';

  return (
    <Screen
      onRefresh={() => {
        void shop.refetch();
        void overview.refetch();
        void wallet.refetch();
      }}
      refreshing={shop.isRefetching || overview.isRefetching}
    >
      <Stack.Screen options={{ title: 'Kênh người bán' }} />

      {/* Thẻ shop */}
      <GradientView
        style={[cardStyle, { flexDirection: 'row', alignItems: 'center', gap: space.md }]}
      >
        <View
          style={{
            borderRadius: radius.round,
            borderWidth: 2,
            borderColor: whiteAlpha(0.7),
            overflow: 'hidden',
          }}
        >
          <Img uri={s?.logoUrl} size={56} rounded />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="title" color={colors.onPrimary} numberOfLines={1}>
            {s?.name ?? 'Shop của tôi'}
          </T>
          {suspended ? (
            <Badge label="Đang bị đình chỉ: sản phẩm tạm ẩn" tone="warning" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: radius.round,
                  backgroundColor: colors.successSoft,
                }}
              />
              <T color={whiteAlpha(0.95)}>Đang hoạt động</T>
            </View>
          )}
        </View>
        {s ? (
          <Pressable
            hitSlop={8}
            onPress={() => router.push({ pathname: '/shop/[id]', params: { id: s.id } })}
            style={{
              borderWidth: 1,
              borderColor: colors.onPrimary,
              borderRadius: radius.sm,
              paddingHorizontal: 10,
              paddingVertical: 6,
            }}
          >
            <T color={colors.onPrimary} bold style={{ fontSize: 13 }}>
              Xem shop
            </T>
          </Pressable>
        ) : null}
      </GradientView>

      {/* Tổng quan (RPT-03) */}
      {overview.isPending ? (
        <Loading full={false} />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <>
          {overview.data.shop.vacation ? (
            <VacationBanner until={overview.data.shop.vacation.until} />
          ) : null}
          <TodoList todo={overview.data.todo} />
        </>
      )}

      {/* Lưới chức năng */}
      <View style={[cardStyle, { gap: space.md }]}>
        <SectionTitle title="Quản lý shop" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg }}>
          {TOOLS.map((t) => (
            <Pressable
              key={t.title}
              onPress={() => router.push(t.href)}
              style={({ pressed }) => [
                { width: '33.33%', alignItems: 'center', gap: 8 },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: radius.lg,
                  backgroundColor: colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={t.icon} size={24} color={colors.primary} />
                {t.href === '/seller/chat' ? (
                  <CountBadge
                    count={chat.data?.shop ?? 0}
                    style={{ position: 'absolute', top: -4, right: -6 }}
                  />
                ) : null}
              </View>
              <T style={{ fontSize: 13 }}>{t.title}</T>
            </Pressable>
          ))}
        </View>
      </View>
      {overview.data ? (
        <>
          <SalesOverview sales={overview.data.sales} />
          <ShopStats shop={overview.data.shop} wallet={wallet.data} />
        </>
      ) : null}
    </Screen>
  );
}
