import { useQuery } from '@tanstack/react-query';
import { router, Stack, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import {
  Badge,
  CountBadge,
  Img,
  Ionicons,
  Screen,
  SectionTitle,
  T,
  type IconName,
} from '@/components/ui';
import { GradientView } from '@/components/ui';
import { useChatUnread } from '@/features/chat/hooks';
import { SELLER_ORDERS_KEY } from '@/features/seller/queries';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { SellerOrderPage, ShopOrderStatus } from '@/lib/order-types';
import { cardStyle, colors, radius, rowBetween, space, whiteAlpha } from '@/theme';

/** Các chức năng của Kênh người bán, xếp thành lưới */
const TOOLS: Array<{ icon: IconName; title: string; href: Href }> = [
  { icon: 'cube-outline', title: 'Sản phẩm', href: '/seller/products' },
  { icon: 'receipt-outline', title: 'Đơn hàng', href: '/seller/orders' },
  { icon: 'return-down-back-outline', title: 'Trả hàng', href: '/seller/returns' },
  { icon: 'pricetags-outline', title: 'Voucher', href: '/seller/vouchers' },
  { icon: 'star-outline', title: 'Đánh giá', href: '/seller/reviews' },
  { icon: 'chatbubbles-outline', title: 'Tin nhắn', href: '/seller/chat' },
  { icon: 'wallet-outline', title: 'Tài chính', href: '/seller/finance' },
  { icon: 'bar-chart-outline', title: 'Báo cáo', href: '/seller/reports' },
  { icon: 'storefront-outline', title: 'Hồ sơ shop', href: '/seller/shop-profile' },
];

/** Ô "Việc cần làm": số đơn con theo trạng thái cần shop xử lý */
const TODO: Array<{ status: ShopOrderStatus; label: string }> = [
  { status: 'TO_CONFIRM', label: 'Chờ xác nhận' },
  { status: 'CONFIRMED', label: 'Chờ lấy hàng' },
  { status: 'CANCEL_REQUESTED', label: 'Yêu cầu hủy' },
  { status: 'RETURNED', label: 'Hàng hoàn về' },
];

/** Trang đầu Kênh người bán: thẻ shop, việc cần làm, lưới chức năng */
export default function SellerHome() {
  const shop = useMyShop();
  const chat = useChatUnread();
  // Chỉ cần số đếm theo trạng thái (counts) nên lấy trang 1 với 1 dòng
  const orders = useQuery({
    queryKey: [...SELLER_ORDERS_KEY, 'counts'],
    queryFn: () =>
      api<SellerOrderPage>(`${API.market}/shops/me/orders`, { query: { pageSize: 1 } }),
  });
  const s = shop.data?.shop;
  const suspended = shop.data?.status === 'SUSPENDED';
  const counts = orders.data?.counts;

  return (
    <Screen
      onRefresh={() => {
        void shop.refetch();
        void orders.refetch();
      }}
      refreshing={shop.isRefetching || orders.isRefetching}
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

      {/* Việc cần làm */}
      <View style={[cardStyle, { gap: space.md }]}>
        <Pressable onPress={() => router.push('/seller/orders')} style={rowBetween}>
          <SectionTitle title="Việc cần làm" />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T variant="caption">Tất cả đơn</T>
            <Ionicons name="chevron-forward" size={14} color={colors.faint} />
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row' }}>
          {TODO.map((t, i) => {
            const n = counts?.[t.status] ?? 0;
            return (
              <Pressable
                key={t.status}
                onPress={() =>
                  router.push({ pathname: '/seller/orders', params: { status: t.status } })
                }
                style={[
                  { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 },
                  i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
                ]}
              >
                <T variant="title" color={n > 0 ? colors.primary : colors.faint}>
                  {orders.isPending ? '–' : formatNumber(n)}
                </T>
                <T variant="caption" center style={{ fontSize: 11 }}>
                  {t.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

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
    </Screen>
  );
}
