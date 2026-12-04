/** Nội dung tin nhắn: bong bóng chữ, ảnh (bucket riêng tư, tải kèm vé), thẻ sản phẩm, thẻ đơn */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Img, Ionicons, T } from '@/components/ui';
import { shopOrderStatusLabel } from '@/features/account/orders';
import { API, getAccessToken } from '@/lib/api';
import type { ChatMessage, ChatRole, OrderCard, ProductCard } from '@/lib/chat-types';
import { SERVER_URL } from '@/lib/config';
import { formatMoney } from '@/lib/format';
import type { ShopOrderStatus } from '@/lib/order-types';
import { blackAlpha, colors, radius } from '@/theme';

/** Ảnh chat trong bucket riêng tư: tải kèm vé đăng nhập, bấm để xem lớn */
export function ChatImage({ imageKey, localUri }: { imageKey?: string | null; localUri?: string }) {
  const [big, setBig] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = getAccessToken();
  const source = localUri
    ? { uri: localUri }
    : {
        uri: `${SERVER_URL}${API.market}/${imageKey}`,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        cacheKey: imageKey ?? undefined,
      };
  if (failed) {
    return (
      <View
        style={{
          width: 180,
          height: 180,
          borderRadius: radius.lg,
          backgroundColor: colors.neutralSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="image-outline" size={28} color={colors.faint} />
        <T variant="caption">Không tải được ảnh</T>
      </View>
    );
  }
  return (
    <>
      <Pressable onPress={() => setBig(true)}>
        <Image
          source={source}
          onError={() => setFailed(true)}
          contentFit="cover"
          style={{
            width: 180,
            height: 180,
            borderRadius: radius.lg,
            backgroundColor: colors.neutralSoft,
          }}
        />
      </Pressable>
      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable
          onPress={() => setBig(false)}
          style={{ flex: 1, backgroundColor: blackAlpha(0.9), justifyContent: 'center' }}
        >
          <Image source={source} contentFit="contain" style={{ width: '100%', height: '80%' }} />
        </Pressable>
      </Modal>
    </>
  );
}

function CardShell({
  image,
  icon,
  onPress,
  children,
}: {
  image: string | null;
  icon: 'cube-outline' | 'receipt-outline';
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        gap: 8,
        width: 240,
        padding: 8,
        borderRadius: radius.lg,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      {image ? (
        <Img uri={image} size={56} style={{ borderRadius: radius.sm }} />
      ) : (
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: radius.sm,
            backgroundColor: colors.neutralSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={22} color={colors.faint} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </Pressable>
  );
}

export function ProductCardView({ card }: { card: ProductCard }) {
  const price =
    card.minPrice === card.maxPrice
      ? formatMoney(card.minPrice)
      : `${formatMoney(card.minPrice)} – ${formatMoney(card.maxPrice)}`;
  return (
    <CardShell
      image={card.image}
      icon="cube-outline"
      onPress={() => router.push(`/product/${card.productId}`)}
    >
      <T numberOfLines={2}>{card.name}</T>
      <T color={colors.primary} bold>
        {price}
      </T>
      <T variant="caption" numberOfLines={1}>
        {card.shopName}
      </T>
    </CardShell>
  );
}

/** Thẻ đơn: người mua mở đơn của mình, shop mở đơn trong Kênh người bán */
export function OrderCardView({ card, role }: { card: OrderCard; role: ChatRole }) {
  const to =
    role === 'BUYER' ? `/account/orders/${card.orderId}` : `/seller/orders/${card.shopOrderId}`;
  return (
    <CardShell image={card.image} icon="receipt-outline" onPress={() => router.push(to as never)}>
      <T bold>Đơn {card.code}</T>
      <T variant="caption" numberOfLines={1}>
        {card.firstItemName}
        {card.itemCount > 1 ? ` và ${card.itemCount - 1} sản phẩm khác` : ''}
      </T>
      <T variant="caption">
        {formatMoney(card.total)} · {shopOrderStatusLabel(card.status as ShopOrderStatus, true)}
      </T>
    </CardShell>
  );
}

/** Nội dung một tin */
export function MessageBody({
  m,
  mine,
  role,
}: {
  m: Pick<ChatMessage, 'type' | 'text' | 'imageKey' | 'card'>;
  mine: boolean;
  role: ChatRole;
}) {
  if (m.type === 'IMAGE' && m.imageKey) return <ChatImage imageKey={m.imageKey} />;
  if (m.card?.kind === 'PRODUCT') return <ProductCardView card={m.card} />;
  if (m.card?.kind === 'ORDER') return <OrderCardView card={m.card} role={role} />;
  return (
    <View
      style={{
        maxWidth: '100%',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radius.lg,
        backgroundColor: mine ? colors.primary : colors.card,
        borderBottomRightRadius: mine ? 4 : 16,
        borderBottomLeftRadius: mine ? 16 : 4,
      }}
    >
      <T color={mine ? colors.onPrimary : colors.text}>{m.text}</T>
    </View>
  );
}
