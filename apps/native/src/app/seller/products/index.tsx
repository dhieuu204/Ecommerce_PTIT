import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { PagedList } from '@/components/paged-list';
import {
  Badge,
  Button,
  Card,
  Field,
  IconButton,
  Ionicons,
  notify,
  notifyError,
  Row,
  SelectField,
  T,
  Tabs,
} from '@/components/ui';
import { ProductsBulkBar, SelectBox } from '@/features/seller/bulk';
import { StockAdjustSheet, StockHistorySheet } from '@/features/seller/stock';
import { priceRange, ProductStatusBadge } from '@/features/seller/labels';
import {
  productPath,
  SELLER_PRODUCTS_KEY,
  sellerProductKey,
  useCategoryTree,
} from '@/features/seller/queries';
import { ProductThumb } from '@/features/seller/ui';
import { useDebounced } from '@/hooks/use-debounced';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api } from '@/lib/api';
import { shareExcel } from '@/lib/download';
import type { ProductStatus, SellerProductRow } from '@/lib/catalog-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import type { Page } from '@/lib/types';
import { colors, space } from '@/theme';

type Tab = ProductStatus | 'ALL';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'ACTIVE', label: 'Đang bán' },
  { value: 'HIDDEN', label: 'Đã ẩn' },
  { value: 'REMOVED', label: 'Bị gỡ' },
];

const variantText = (n: number) => (n > 1 ? `${n} phân loại` : 'Không phân loại');

/**
 * Kênh người bán › Sản phẩm (CAT-02, INV-01, SHP-12): lọc theo trạng thái, danh mục, tên; ẩn/hiện, ghim lên
 * trang shop, điều chỉnh tồn, xem lịch sử tồn; chọn nhiều để làm một lần.
 */
export default function SellerProductsScreen() {
  // ?status= mở sẵn một trạng thái (mục "Việc đang chờ" ở trang đầu Kênh người bán)
  const params = useLocalSearchParams<{ status?: Tab }>();
  const [status, setStatus] = useState<Tab>(
    TABS.some((t) => t.value === params.status) ? (params.status as Tab) : 'ALL',
  );
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  // Chờ gõ xong mới tìm
  const q = useDebounced(search.trim());
  const [stockFor, setStockFor] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const categories = useCategoryTree();
  const shop = useMyShop();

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
      ...(c.children ?? []).map((ch) => ({
        value: ch.id,
        label: `   ${ch.name}`,
        description: c.name,
      })),
    ]),
  ];
  // Chỉ giữ lựa chọn còn nhìn thấy trong danh sách đang lọc
  const rows = list.items;
  const chosen = picking ? selected.filter((id) => rows.some((p) => p.id === id)) : [];
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const toggle = (id: string) =>
    setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const stopPicking = () => {
    setPicking(false);
    setSelected([]);
  };
  /** Xuất Excel mọi sản phẩm của shop (như web), mở bảng chia sẻ để lưu hoặc gửi */
  async function exportExcel() {
    setExporting(true);
    try {
      await shareExcel(
        `${API.market}/shops/me/products/export`,
        undefined,
        'san-pham.xlsx',
        'Xuất Excel sản phẩm',
      );
    } catch (e) {
      notifyError(e);
    } finally {
      setExporting(false);
    }
  }
  const filtered = !!(q || categoryId || status !== 'ALL');
  const shopActive = shop.data?.status === 'ACTIVE';

  const clearFilters = () => {
    setSearch('');
    setCategoryId('');
    setStatus('ALL');
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Sản phẩm của shop',
          headerRight: () => (
            <Row gap={2}>
              <IconButton
                name="document-text-outline"
                color={colors.onPrimary}
                accessibilityLabel="Xuất Excel"
                onPress={exporting ? undefined : () => void exportExcel()}
              />
              <IconButton
                name="add"
                color={colors.onPrimary}
                accessibilityLabel="Thêm sản phẩm"
                onPress={() => router.push('/seller/products/new')}
              />
            </Row>
          ),
        }}
      />
      <PagedList
        list={list}
        keyOf={(p) => p.id}
        onRefresh={() => void counts.refetch()}
        header={
          <>
            <Tabs
              value={status}
              onChange={setStatus}
              options={TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
            />
            <View style={{ padding: space.md, gap: space.sm, backgroundColor: colors.card }}>
              <Field placeholder="Tìm tên sản phẩm…" value={search} onChangeText={setSearch} />
              <SelectField
                value={categoryId}
                options={categoryOptions}
                onChange={setCategoryId}
                placeholder="Mọi danh mục"
                searchable
              />
              {rows.length > 0 ? (
                <Row between>
                  {picking ? (
                    <SelectBox
                      checked={allChosen}
                      label={`Chọn cả ${rows.length} đang hiện`}
                      onPress={() => setSelected(allChosen ? [] : rows.map((p) => p.id))}
                    />
                  ) : (
                    <View />
                  )}
                  <Button
                    small
                    variant="ghost"
                    icon={picking ? 'close' : 'checkbox-outline'}
                    title={picking ? 'Thôi chọn' : 'Chọn nhiều'}
                    onPress={picking ? stopPicking : () => setPicking(true)}
                  />
                </Row>
              ) : null}
            </View>
          </>
        }
        emptyIcon={filtered ? 'search-outline' : 'cube-outline'}
        emptyTitle={filtered ? 'Không có sản phẩm khớp bộ lọc' : 'Shop chưa có sản phẩm nào'}
        emptyText={
          filtered
            ? 'Thử từ khóa khác, chọn danh mục khác hoặc tab Tất cả.'
            : 'Thêm ảnh, giá, phân loại và tồn kho. Đăng xong là hàng lên sàn ngay.'
        }
        emptyAction={
          filtered ? (
            <Button title="Bỏ lọc" variant="outline" onPress={clearFilters} />
          ) : (
            <Button
              title="Thêm sản phẩm đầu tiên"
              icon="add"
              onPress={() => router.push('/seller/products/new')}
            />
          )
        }
        listFooter={
          <T variant="caption" style={{ marginTop: 4 }}>
            "Còn bán" = tồn kho trừ số đang giữ cho đơn chưa thanh toán. Tô vàng khi còn bán từ{' '}
            {PRODUCT_LIMITS.lowStock} trở xuống.
          </T>
        }
        renderItem={(item) => (
          <ProductCard
            row={item}
            picked={picking ? chosen.includes(item.id) : undefined}
            onPick={() => toggle(item.id)}
            shopActive={shopActive}
            onStock={() => setStockFor(item.id)}
            onHistory={() => setHistoryFor(item.id)}
          />
        )}
      />

      <StockAdjustSheet productId={stockFor} onClose={() => setStockFor(null)} />
      <StockHistorySheet productId={historyFor} onClose={() => setHistoryFor(null)} />
      <ProductsBulkBar ids={chosen} onClear={() => setSelected([])} />
    </View>
  );
}

function ProductCard({
  row: p,
  picked,
  onPick,
  shopActive,
  onStock,
  onHistory,
}: {
  row: SellerProductRow;
  /** Đang chọn nhiều: true/false; không chọn: undefined */
  picked?: boolean;
  onPick: () => void;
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

  async function togglePin() {
    setBusy(true);
    try {
      await api(`${productPath(p.id)}/pin`, { method: 'PATCH', body: { pinned: !p.pinned } });
      await queryClient.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY });
      notify(p.pinned ? 'Đã bỏ ghim.' : 'Đã ghim lên đầu trang shop.');
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  /** Menu "⋯": lịch sử tồn, ghim, ẩn/hiện, xem trên sàn */
  const openMenu = () => {
    const buttons: Array<{ text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }> =
      [
        { text: 'Lịch sử tồn kho', onPress: onHistory },
        { text: p.pinned ? 'Bỏ ghim' : 'Ghim lên trang shop', onPress: () => void togglePin() },
      ];
    if (p.status !== 'REMOVED') {
      buttons.push({
        text: hide ? 'Ẩn khỏi sàn' : 'Hiện lại (bán tiếp)',
        onPress: () => void toggle(),
      });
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
    <Card
      onPress={picked === undefined ? () => router.push(`/seller/products/${p.id}`) : onPick}
      style={{ gap: 10 }}
    >
      {picked !== undefined ? (
        <SelectBox checked={picked} label={picked ? 'Đã chọn' : 'Chọn'} onPress={onPick} />
      ) : null}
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
        {p.pinned ? (
          <Row gap={2}>
            <Ionicons name="pin" size={13} color={colors.primary} />
            <T variant="caption" bold color={colors.primary}>
              Ghim
            </T>
          </Row>
        ) : null}
        <T variant="caption">
          Còn bán{' '}
          <T
            variant="caption"
            bold
            color={out ? colors.danger : low ? colors.warning : colors.text}
          >
            {p.totalAvailable}
          </T>
          /{p.totalStock}
        </T>
        {out ? (
          <Badge label="Hết hàng" tone="danger" />
        ) : low ? (
          <Badge label="Sắp hết" tone="warning" />
        ) : null}
        <T variant="caption">Đã bán {formatNumber(p.soldCount)}</T>
      </Row>
      {p.status === 'REMOVED' && p.removedReason ? (
        <T variant="caption" color={colors.danger}>
          Lý do gỡ: {p.removedReason}
        </T>
      ) : null}
      <T variant="caption">Sửa {formatDateTime(p.updatedAt)}</T>
      <Row gap={8}>
        <Button
          flex
          small
          title="Sửa"
          icon="create-outline"
          variant="secondary"
          onPress={() => router.push(`/seller/products/${p.id}`)}
        />
        <Button
          flex
          small
          title="Tồn kho"
          icon="cube-outline"
          variant="secondary"
          onPress={onStock}
        />
        <Button
          small
          title=""
          icon="ellipsis-horizontal"
          variant="secondary"
          loading={busy}
          onPress={openMenu}
        />
      </Row>
    </Card>
  );
}
