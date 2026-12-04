import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Page } from '@san/shared';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Img, Row, T, Tabs } from '@/components/ui';
import { shortId } from '@/features/admin/labels';
import { AdminList, SearchBar } from '@/features/admin/parts';
import { useDebounced } from '@/hooks/use-debounced';
import { useShopOwners } from '@/features/admin/shop-owners';
import { API, api } from '@/lib/api';
import type { AdminShopRow, AdminShopStatus } from '@/lib/catalog-types';
import { formatDate, formatNumber } from '@/lib/format';
import { radius } from '@/theme';

type Tab = AdminShopStatus | 'ALL';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'ACTIVE', label: 'Đang hoạt động' },
  { value: 'SUSPENDED', label: 'Bị đình chỉ' },
];

/**
 * Quản trị › Quản lý shop (SHP-04, MODERATION): shop đã duyệt, lọc trạng thái, tìm theo tên.
 * Bấm vào shop để xem chi tiết, đình chỉ hoặc khôi phục.
 */
export default function ShopsScreen() {
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen options={{ title: 'Quản lý shop' }} />
      <ShopList />
    </RequirePermission>
  );
}

function ShopList() {
  const [status, setStatus] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const owners = useShopOwners();
  const counts = useQuery({
    queryKey: ['admin', 'shops', 'counts', q],
    queryFn: async () => {
      const count = (s?: AdminShopStatus) =>
        api<Page<AdminShopRow>>(`${API.market}/admin/shops`, {
          query: { status: s, q, page: 1, pageSize: 1 },
        }).then((r) => r.total);
      const [ALL, ACTIVE, SUSPENDED] = await Promise.all([
        count(),
        count('ACTIVE'),
        count('SUSPENDED'),
      ]);
      return { ALL, ACTIVE, SUSPENDED } as Record<Tab, number>;
    },
    placeholderData: keepPreviousData,
  });

  return (
    <AdminList<AdminShopRow>
      queryKey={['admin', 'shops']}
      path={`${API.market}/admin/shops`}
      query={{ status: status === 'ALL' ? undefined : status, q }}
      keyOf={(s) => s.id}
      emptyIcon="storefront-outline"
      emptyTitle={q ? 'Không có shop khớp từ khóa' : 'Chưa có shop nào'}
      emptyText={
        q
          ? 'Thử từ khóa khác, hoặc chọn tab "Tất cả".'
          : status === 'SUSPENDED'
            ? 'Không có shop nào đang bị đình chỉ.'
            : 'Shop hiện ở đây sau khi hồ sơ mở shop được duyệt.'
      }
      header={
        <>
          <Tabs
            value={status}
            onChange={setStatus}
            options={TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
          />
          <SearchBar value={search} onChange={setSearch} placeholder="Tìm tên shop…" />
        </>
      }
      renderItem={(s) => {
        const owner = owners.data?.get(s.id);
        return (
          <Card onPress={() => router.push(`/admin/shops/${s.id}`)}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Img uri={s.logoUrl} size={44} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="subtitle" numberOfLines={1}>
                  {s.name}
                </T>
                <T variant="caption" numberOfLines={1}>
                  {owner ? `${owner.ownerName} · ${owner.ownerEmail}` : shortId(s.ownerId)}
                </T>
                <Row wrap gap={6}>
                  <Badge
                    label={s.status === 'ACTIVE' ? 'Đang hoạt động' : 'Bị đình chỉ'}
                    tone={s.status === 'ACTIVE' ? 'success' : 'danger'}
                  />
                  <T variant="caption">
                    {formatNumber(s.productCount)} sản phẩm · duyệt{' '}
                    {formatDate(s.approvedAt) || '—'}
                  </T>
                </Row>
                {s.status === 'SUSPENDED' && s.suspendReason ? (
                  <T variant="caption" numberOfLines={2}>
                    Lý do: {s.suspendReason}
                  </T>
                ) : null}
              </View>
            </Row>
          </Card>
        );
      }}
    />
  );
}
