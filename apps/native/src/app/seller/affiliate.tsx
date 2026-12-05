/**
 * Kênh người bán › Tiếp thị liên kết (P7, AFF-02, AFF-06), như apps/web/src/pages/seller/affiliate.tsx: bật, đặt,
 * tắt hoa hồng cho nhiều sản phẩm một lần; xem đơn qua cộng tác viên. Hoa hồng shop trả, trừ vào tiền shop nhận;
 * đổi % chỉ áp cho đơn đặt sau đó. Mức cho phép lấy từ cấu hình sàn.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  T,
  Tabs,
  TextInput,
} from '@/components/ui';
import { ShopOrderStatusBadge } from '@/features/seller/labels';
import { ConfirmSheet } from '@/features/seller/ui';
import type { SellerAffiliateOrder } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import type { SellerProductRow } from '@/lib/catalog-types';
import { formatDateTime, formatMoney, formatNumber, ratePercent } from '@/lib/format';
import type { ShopOrderStatus } from '@/lib/order-types';
import { usePagedList } from '@/lib/paging';
import { errorMessage } from '@/lib/query';
import { cardStyle, colors, radius, space } from '@/theme';

const PAGE_SIZE = 20;
const KEY = ['seller', 'affiliate'] as const;
type Tab = 'PRODUCTS' | 'ORDERS';

export default function SellerAffiliateScreen() {
  const [tab, setTab] = useState<Tab>('PRODUCTS');
  const range = useQuery({
    queryKey: [...KEY, 'range'],
    queryFn: () => api<{ min: number; max: number }>(`${API.market}/shops/me/affiliate-settings`),
  });
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Tiếp thị liên kết' }} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'PRODUCTS', label: 'Hoa hồng sản phẩm' },
          { value: 'ORDERS', label: 'Đơn qua cộng tác viên' },
        ]}
      />
      {tab === 'PRODUCTS' ? <ProductCommissions range={range.data ?? null} /> : <AffiliateOrders />}
    </View>
  );
}

function ProductCommissions({ range }: { range: { min: number; max: number } | null }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [setting, setSetting] = useState(false);
  const [turningOff, setTurningOff] = useState(false);
  const [percent, setPercent] = useState('');
  const list = usePagedList<SellerProductRow>(
    [...KEY, 'products'],
    `${API.market}/shops/me/products`,
    { q: q || undefined },
    { pageSize: PAGE_SIZE },
  );
  const save = useMutation({
    mutationFn: (rate: number | null) =>
      api<{ updated: number }>(`${API.market}/shops/me/product-commissions`, {
        method: 'PUT',
        body: { productIds: [...selected], rate },
      }),
    onSuccess: (r, rate) => {
      void qc.invalidateQueries({ queryKey: KEY });
      setSelected(new Set());
      notify(
        rate === null
          ? `Đã tắt hoa hồng cho ${r.updated} sản phẩm.`
          : `Đã đặt hoa hồng ${ratePercent(rate)} cho ${r.updated} sản phẩm.`,
      );
    },
    onError: (e) => notify(errorMessage(e)),
  });
  const rows = list.items;
  const allLoaded = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // Phần trăm nhập tay → phần vạn (5,5% → 550)
  const rate = Math.round(Number(percent.replace(',', '.')) * 100);
  const rateError =
    !percent.trim() || !Number.isFinite(rate)
      ? 'Nhập % hoa hồng.'
      : range && (rate < range.min || rate > range.max)
        ? `Từ ${ratePercent(range.min)} đến ${ratePercent(range.max)}.`
        : null;

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      {range ? (
        <T variant="caption">
          Cộng tác viên chia sẻ link sản phẩm của shop. Bạn đặt hoa hồng từ {ratePercent(range.min)}{' '}
          đến {ratePercent(range.max)} tiền hàng sau voucher shop; chỉ trả khi đơn hoàn tất.
        </T>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
        }}
      >
        <Ionicons name="search" size={18} color={colors.faint} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => setQ(search.trim())}
          placeholder="Tìm sản phẩm"
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          style={{ flex: 1, paddingVertical: 10, color: colors.text }}
        />
      </View>
      <Row between>
        <Pressable
          onPress={() =>
            setSelected((s) => {
              const n = new Set(s);
              for (const r of rows) {
                if (allLoaded) n.delete(r.id);
                else n.add(r.id);
              }
              return n;
            })
          }
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Ionicons
            name={allLoaded ? 'checkbox' : 'square-outline'}
            size={20}
            color={allLoaded ? colors.primary : colors.muted}
          />
          <T variant="caption">Chọn tất cả đã tải · đã chọn {selected.size}</T>
        </Pressable>
      </Row>
      <Row>
        <Button
          small
          flex
          title="Đặt hoa hồng"
          disabled={selected.size === 0}
          onPress={() => {
            setPercent('');
            setSetting(true);
          }}
        />
        <Button
          small
          flex
          variant="outline"
          title="Tắt"
          disabled={selected.size === 0}
          onPress={() => setTurningOff(true)}
        />
      </Row>
    </View>
  );

  return (
    <>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: space.md, gap: space.sm }}
          keyboardShouldPersistTaps="handled"
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          ListEmptyComponent={
            list.isPending ? (
              <Loading full={false} />
            ) : (
              <EmptyState icon="cube-outline" title="Chưa có sản phẩm nào" />
            )
          }
          renderItem={({ item: p }) => {
            const on = selected.has(p.id);
            return (
              <Pressable
                onPress={() => toggle(p.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={[
                  cardStyle,
                  { flexDirection: 'row', alignItems: 'center', gap: space.sm },
                  on && { borderWidth: 1, borderColor: colors.primary },
                ]}
              >
                <Ionicons
                  name={on ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={on ? colors.primary : colors.muted}
                />
                <Img uri={p.image} size={48} style={{ borderRadius: radius.sm }} />
                <View style={{ flex: 1 }}>
                  <T numberOfLines={2}>{p.name}</T>
                  <T variant="caption">
                    {formatMoney(p.minPrice)} · đã bán {formatNumber(p.soldCount)}
                  </T>
                </View>
                {p.commissionRate ? (
                  <T bold color={colors.primary}>
                    {ratePercent(p.commissionRate)}
                  </T>
                ) : (
                  <T variant="caption">Chưa bật</T>
                )}
              </Pressable>
            );
          }}
        />
      )}
      <ConfirmSheet
        visible={setting}
        onClose={() => setSetting(false)}
        title={`Đặt hoa hồng cho ${selected.size} sản phẩm`}
        description="Áp dụng cho đơn đặt sau khi lưu; đơn đã đặt giữ mức cũ."
        confirmLabel="Lưu"
        disabled={!!rateError}
        onConfirm={() => save.mutateAsync(rate)}
      >
        <Field
          label="Hoa hồng (% tiền hàng sau voucher shop)"
          keyboardType="decimal-pad"
          placeholder="Ví dụ: 5"
          value={percent}
          onChangeText={(x) => setPercent(x.replace(/[^\d.,]/g, ''))}
          error={percent ? (rateError ?? undefined) : undefined}
        />
      </ConfirmSheet>
      <ConfirmSheet
        visible={turningOff}
        onClose={() => setTurningOff(false)}
        title={`Tắt hoa hồng cho ${selected.size} sản phẩm?`}
        description="Cộng tác viên không lấy được link mới cho các sản phẩm này; đơn đã đặt vẫn trả hoa hồng như cũ."
        confirmLabel="Tắt hoa hồng"
        danger
        onConfirm={() => save.mutateAsync(null)}
      />
    </>
  );
}

function AffiliateOrders() {
  const list = usePagedList<SellerAffiliateOrder>(
    [...KEY, 'orders'],
    `${API.market}/shops/me/affiliate-orders`,
    {},
    { pageSize: PAGE_SIZE },
  );
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.items}
      keyExtractor={(o) => o.id}
      contentContainerStyle={{ padding: space.md, gap: space.sm }}
      onEndReached={list.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => void list.refetch()}
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      ListEmptyComponent={
        list.isPending ? (
          <Loading full={false} />
        ) : (
          <EmptyState
            icon="receipt-outline"
            title="Chưa có đơn nào qua cộng tác viên"
            description="Bật hoa hồng cho sản phẩm để cộng tác viên giới thiệu hàng của shop."
          />
        )
      }
      renderItem={({ item: o }) => (
        <Pressable
          onPress={() => router.push(`/seller/orders/${o.id}`)}
          style={[cardStyle, { gap: 4 }]}
        >
          <Row between wrap gap={6}>
            <Row gap={6} wrap style={{ flexShrink: 1 }}>
              <T bold color={colors.primary}>
                {o.code}
              </T>
              <ShopOrderStatusBadge status={o.status as ShopOrderStatus} paid />
            </Row>
            <View style={{ alignItems: 'flex-end' }}>
              <T variant="caption">Hoa hồng</T>
              <T bold color={colors.primary}>
                {formatMoney(o.commission)}
              </T>
            </View>
          </Row>
          <T variant="caption">
            Qua {o.affiliateName} · tiền hàng {formatMoney(o.subtotal - o.shopDiscount)} ·{' '}
            {formatDateTime(o.createdAt)}
          </T>
        </Pressable>
      )}
    />
  );
}
