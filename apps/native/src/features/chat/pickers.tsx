/** Chọn sản phẩm của shop / đơn của tôi ở shop để gửi thẻ trong chat (giống chat-pickers.tsx bản web) */
import type { Page } from '@san/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Divider, Field, Img, Loading, Sheet, T } from '@/components/ui';
import { shopOrderStatusLabel } from '@/features/account/orders';
import { API, api } from '@/lib/api';
import type { ProductCardData } from '@/lib/catalog-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { Order } from '@/lib/order-types';
import { errorMessage } from '@/lib/query';
import { radius } from '@/theme';
import { CHAT_KEY } from './hooks';

function PickRow({
  image,
  title,
  sub,
  onPress,
}: {
  image: string | null;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10 }}>
      <Img uri={image} size={48} style={{ borderRadius: radius.sm }} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={2}>{title}</T>
        <T variant="caption">{sub}</T>
      </View>
    </Pressable>
  );
}

function ListState({
  pending,
  error,
  empty,
}: {
  pending: boolean;
  error: unknown;
  empty: string | null;
}) {
  if (pending) return <Loading full={false} />;
  if (error) return <T muted>{errorMessage(error)}</T>;
  if (empty)
    return (
      <T muted center style={{ padding: 16 }}>
        {empty}
      </T>
    );
  return null;
}

export function ProductPicker({
  shopId,
  visible,
  onClose,
  onPick,
}: {
  shopId: string;
  visible: boolean;
  onClose: () => void;
  onPick: (productId: string, name: string) => void;
}) {
  const [term, setTerm] = useState('');
  const list = useQuery({
    queryKey: [...CHAT_KEY, 'pick-products', shopId, term],
    queryFn: () =>
      api<Page<ProductCardData>>(`${API.market}/products`, {
        query: { shopId, q: term.trim() || undefined, pageSize: 20 },
      }),
    enabled: visible,
  });
  const items = list.data?.items ?? [];
  return (
    <Sheet visible={visible} onClose={onClose} title="Gửi sản phẩm">
      <Field placeholder="Tìm theo tên sản phẩm" value={term} onChangeText={setTerm} />
      <ListState
        pending={list.isPending}
        error={list.error}
        empty={!list.isPending && items.length === 0 ? 'Không có sản phẩm phù hợp.' : null}
      />
      {items.map((p, i) => (
        <View key={p.id}>
          {i > 0 ? <Divider /> : null}
          <PickRow
            image={p.image}
            title={p.name}
            sub={
              p.minPrice === p.maxPrice
                ? formatMoney(p.minPrice)
                : `${formatMoney(p.minPrice)} – ${formatMoney(p.maxPrice)}`
            }
            onPress={() => onPick(p.id, p.name)}
          />
        </View>
      ))}
    </Sheet>
  );
}

/** Người mua chọn một đơn của mình ở shop này (lấy trong 50 đơn gần nhất) */
export function OrderPicker({
  shopId,
  visible,
  onClose,
  onPick,
}: {
  shopId: string;
  visible: boolean;
  onClose: () => void;
  onPick: (shopOrderId: string, code: string) => void;
}) {
  const list = useQuery({
    queryKey: [...CHAT_KEY, 'pick-orders'],
    queryFn: () => api<Page<Order>>(`${API.market}/orders`, { query: { pageSize: 50 } }),
    enabled: visible,
  });
  const rows = (list.data?.items ?? []).flatMap((o) =>
    o.shopOrders.filter((so) => so.shop.id === shopId).map((so) => ({ so, order: o })),
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="Gửi đơn hàng">
      <T muted>Chọn đơn bạn đã đặt ở shop này để shop xem nhanh.</T>
      <ListState
        pending={list.isPending}
        error={list.error}
        empty={!list.isPending && rows.length === 0 ? 'Bạn chưa có đơn nào ở shop này.' : null}
      />
      {rows.map(({ so, order }, i) => (
        <View key={so.id}>
          {i > 0 ? <Divider /> : null}
          <PickRow
            image={so.items[0]?.image ?? null}
            title={`Đơn ${so.code} · ${so.items[0]?.productName ?? ''}`}
            sub={`${formatMoney(so.total)} · ${shopOrderStatusLabel(so.status, order.paymentStatus !== 'UNPAID')} · ${formatDateTime(order.createdAt)}`}
            onPress={() => onPick(so.id, so.code)}
          />
        </View>
      ))}
    </Sheet>
  );
}
