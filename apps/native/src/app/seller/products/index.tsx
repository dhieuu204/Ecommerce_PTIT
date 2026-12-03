import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Loading,
  notify,
  notifyError,
  Row,
  SelectField,
  T,
  Tabs,
} from '@/components/ui';
import { StockAdjustSheet, StockHistorySheet } from '@/features/seller/stock';
import {
  priceRange,
  productPath,
  ProductStatusBadge,
  ProductThumb,
  SELLER_PRODUCTS_KEY,
  sellerProductKey,
  useCategoryTree,
} from '@/features/seller/shared';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api } from '@/lib/api';
import type { ProductStatus, SellerProductRow } from '@/lib/catalog-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import type { Page } from '@/lib/types';
import { colors } from '@/theme';

type Tab = ProductStatus | 'ALL';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'ACTIVE', label: 'Đang bán' },
  { value: 'HIDDEN', label: 'Đã ẩn' },
  { value: 'REMOVED', label: 'Bị gỡ' },
];

const variantText = (n: number) => (n > 1 ? `${n} phân loại` : 'Không phân loại');

/**
 * Kênh người bán › Sản phẩm (CAT-02, INV-01): lọc theo trạng thái, danh mục, tên; ẩn/hiện, điều chỉnh
 * tồn, xem lịch sử tồn.
 */
export default function SellerProductsScreen() {
  const [status, setStatus] = useState<Tab>('ALL');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [stockFor, setStockFor] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const categories = useCategoryTree();
  const shop = useMyShop();

  // Chờ gõ xong 400ms mới tìm
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  const list = usePagedList<SellerProductRow>(
    [...SELLER_PRODUCTS_KEY, 'list'],
    `${API.market}/shops/me/products`,
    { status: status === 'ALL' ? undefined : status, categoryId, q },
  );
  // Số sản phẩm mỗi tab (theo danh mục, từ khóa đang lọc)
  const counts = useQuery({
    queryKey: [...SELLER_PRODUCTS_KEY, 'counts', { categoryId, q }],
    queryFn: async () => {
      const count = (s?: ProductStatus) =>
        api<Page<SellerProductRow>>(`${API.market}/shops/me/products`, {
          query: { status: s, categoryId, q, page: 1, pageSize: 1 },
        }).then((r) => r.total);
      const [ALL, ACTIVE, HIDDEN, REMOVED] = await Promise.all([
        count(),
        count('ACTIVE'),
        count('HIDDEN'),
        count('REMOVED'),
      ]);
      return { ALL, ACTIVE, HIDDEN, REMOVED } as Record<Tab, number>;
    },
  });

  const categoryOptions = [
    { value: '', label: 'Mọi danh mục' },
    ...(categories.data ?? []).flatMap((c) => [
      { value: c.id, label: `Tất cả ${c.name.toLowerCase()}` },
      ...(c.children ?? []).map((ch) => ({ value: ch.id, label: `   ${ch.name}`, description: c.name })),
    ]),
  ];
  const filtered = !!(q || categoryId || status !== 'ALL');
  const shopActive = shop.data?.status === 'ACTIVE';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title: 'Sản phẩm của shop',
          headerRight: () => (
            <IconButton name="add" color="#fff" onPress={() => router.push('/seller/products/new')} />
          ),
        }}
      />
      <Tabs
        value={status}
        onChange={setStatus}
        options={TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
      />
      <View style={{ padding: 12, gap: 8, backgroundColor: '#fff' }}>
        <Field placeholder="Tìm tên sản phẩm…" value={search} onChangeText={setSearch} />
        <SelectField
          value={categoryId}
          options={categoryOptions}
          onChange={setCategoryId}
          placeholder="Mọi danh mục"
          searchable
        />
      </View>

      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: 12, gap: 10, flexGrow: 1 }}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.4}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => {
            void list.refetch();
            void counts.refetch();
          }}
          ListEmptyComponent={
            filtered ? (
              <EmptyState
                icon="search-outline"
                title="Không có sản phẩm khớp bộ lọc"
                description="Thử từ khóa khác, chọn danh mục khác hoặc tab Tất cả."
                action={
                  <Button
                    title="Bỏ lọc"
                    variant="outline"
                    onPress={() => {
                      setSearch('');
                      setCategoryId('');
                      setStatus('ALL');
                    }}
                  />
                }
              />
            ) : (
              <EmptyState
                icon="cube-outline"
                title="Shop chưa có sản phẩm nào"
                description="Thêm ảnh, giá, phân loại và tồn kho. Đăng xong là hàng lên sàn ngay."
                action={
                  <Button title="Thêm sản phẩm đầu tiên" icon="add" onPress={() => router.push('/seller/products/new')} />
                }
              />
            )
          }
          ListFooterComponent={
            list.items.length ? (
              <T variant="caption" style={{ marginTop: 4 }}>
                "Còn bán" = tồn kho trừ số đang giữ cho đơn chưa thanh toán. Tô vàng khi còn bán từ{' '}
                {PRODUCT_LIMITS.lowStock} trở xuống.
              </T>
            ) : undefined
          }
          renderItem={({ item }) => (
            <ProductCard
              row={item}
              shopActive={shopActive}
              onStock={() => setStockFor(item.id)}
              onHistory={() => setHistoryFor(item.id)}
            />
          )}
        />
      )}

      <StockAdjustSheet productId={stockFor} onClose={() => setStockFor(null)} />
      <StockHistorySheet productId={historyFor} onClose={() => setHistoryFor(null)} />
    </View>
  );
}

function ProductCard({
  row: p,
  shopActive,
  onStock,
  onHistory,
}: {
  row: SellerProductRow;
  shopActive: boolean;
  onStock: () => void;
  onHistory: () => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const hide = p.status === 'ACTIVE';
  const out = p.totalAvailable <= 0;
  const low = !out && p.totalAvailable <= PRODUCT_LIMITS.lowStock;

  async function toggle() {
    setBusy(true);
    try {
      const result = await api(`${productPath(p.id)}/status`, {
        method: 'PATCH',
        body: { status: hide ? 'HIDDEN' : 'ACTIVE' },
      });
      queryClient.setQueryData(sellerProductKey(p.id), result);
      await queryClient.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY });
      notify(hide ? 'Đã ẩn sản phẩm khỏi sàn.' : 'Sản phẩm đã bán trở lại.');
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  /** Menu "⋯": lịch sử tồn, ẩn/hiện, xem trên sàn */
  const openMenu = () => {
    const buttons: Array<{ text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }> = [
      { text: 'Lịch sử tồn kho', onPress: onHistory },
    ];
    if (p.status !== 'REMOVED') {
      buttons.push({ text: hide ? 'Ẩn khỏi sàn' : 'Hiện lại (bán tiếp)', onPress: () => void toggle() });
    }
    if (p.status === 'ACTIVE' && shopActive) {
      buttons.push({ text: 'Xem trên sàn', onPress: () => router.push(`/product/${p.id}`) });
    }
    buttons.push({ text: 'Đóng', style: 'cancel' });
    Alert.alert(
      p.name,
      p.status === 'REMOVED' ? 'Bị gỡ: không tự bật bán được.' : undefined,
      buttons,
    );
  };

  return (
    <Card onPress={() => router.push(`/seller/products/${p.id}`)} style={{ gap: 10 }}>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <ProductThumb url={p.image} size={72} />
        <View style={{ flex: 1, gap: 2 }}>
          <T numberOfLines={2} bold>
            {p.name}
          </T>
          <T variant="caption" numberOfLines={1}>
            {p.categoryName} · {variantText(p.variantCount)}
          </T>
          <T bold color={colors.primary}>
            {priceRange(p.minPrice, p.maxPrice)}
          </T>
        </View>
      </Row>
      <Row wrap gap={8}>
        <ProductStatusBadge status={p.status} />
        <T variant="caption">
          Còn bán{' '}
          <T variant="caption" bold color={out ? colors.danger : low ? colors.warning : colors.text}>
            {p.totalAvailable}
          </T>
          /{p.totalStock}
        </T>
        {out ? <Badge label="Hết hàng" tone="danger" /> : low ? <Badge label="Sắp hết" tone="warning" /> : null}
        <T variant="caption">Đã bán {formatNumber(p.soldCount)}</T>
      </Row>
      {p.status === 'REMOVED' && p.removedReason ? (
        <T variant="caption" color={colors.danger}>
          Lý do gỡ: {p.removedReason}
        </T>
      ) : null}
      <T variant="caption">Sửa {formatDateTime(p.updatedAt)}</T>
      <Row gap={8}>
        <Button flex small title="Sửa" icon="create-outline" variant="secondary" onPress={() => router.push(`/seller/products/${p.id}`)} />
        <Button flex small title="Tồn kho" icon="cube-outline" variant="secondary" onPress={onStock} />
        <Button small title="" icon="ellipsis-horizontal" variant="secondary" loading={busy} onPress={openMenu} />
      </Row>
    </Card>
  );
}
