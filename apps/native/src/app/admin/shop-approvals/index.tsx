import { useQuery } from '@tanstack/react-query';
import type { Page } from '@san/shared';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Badge, Card, Row, T, Tabs } from '@/components/ui';
import {
  APPROVAL_STATUS,
  APPROVAL_TYPE,
  hoursSince,
  OVERDUE_HOURS,
  waited,
} from '@/features/admin/labels';
import { AdminList, FilterChips, SearchBar } from '@/features/admin/parts';
import { useDebounced } from '@/hooks/use-debounced';
import type { ApprovalStatus, ApprovalType, ShopApprovalRow } from '@/lib/admin-types';
import { API, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/theme';

const approvalsKey = ['admin', 'shop-approvals'] as const;

const TABS: Array<{ value: ApprovalStatus | 'ALL'; label: string }> = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
  { value: 'REPLACED', label: 'Đã bị thay' },
  { value: 'ALL', label: 'Tất cả' },
];

/** Quản trị › Duyệt shop (SHP-02): hồ sơ mở shop và yêu cầu đổi thông tin, nộp sớm nhất lên đầu */
export default function ShopApprovalsScreen() {
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen options={{ title: 'Duyệt shop' }} />
      <ApprovalList />
    </RequirePermission>
  );
}

function ApprovalList() {
  const [status, setStatus] = useState<ApprovalStatus | 'ALL'>('PENDING');
  const [type, setType] = useState<ApprovalType | ''>('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());

  // Số hồ sơ đang chờ (luôn hiện trên tab "Chờ duyệt")
  const pending = useQuery({
    queryKey: [...approvalsKey, 'pending-count', type],
    queryFn: () =>
      api<Page<ShopApprovalRow>>(`${API.approval}/admin/shop-approvals`, {
        query: { status: 'PENDING', type: type || undefined, page: 1, pageSize: 1 },
      }),
  });

  return (
    <AdminList<ShopApprovalRow>
      queryKey={approvalsKey}
      path={`${API.approval}/admin/shop-approvals`}
      query={{
        status: status === 'ALL' ? undefined : status,
        type: type || undefined,
        q: q || undefined,
      }}
      keyOf={(r) => r.id}
      emptyIcon="clipboard-outline"
      emptyTitle={
        q
          ? 'Không có hồ sơ khớp từ khóa'
          : status === 'PENDING'
            ? 'Không còn hồ sơ chờ duyệt'
            : 'Chưa có hồ sơ nào'
      }
      emptyText={
        q
          ? 'Thử từ khóa khác, hoặc chọn tab "Tất cả".'
          : status === 'PENDING'
            ? 'Bạn đã xử lý hết. Hồ sơ mới sẽ hiện ở đây khi seller nộp.'
            : undefined
      }
      header={
        <>
          <Tabs
            value={status}
            onChange={setStatus}
            options={TABS.map((t) => ({
              ...t,
              count: t.value === 'PENDING' ? pending.data?.total : undefined,
            }))}
          />
          <SearchBar value={search} onChange={setSearch} placeholder="Tìm tên shop, chủ shop…" />
          <FilterChips
            value={type}
            onChange={setType}
            options={[
              { value: '', label: 'Loại: Tất cả' },
              { value: 'REGISTER', label: 'Mở shop' },
              { value: 'CHANGE', label: 'Đổi thông tin' },
            ]}
          />
        </>
      }
      renderItem={(r) => <ApprovalCard r={r} />}
    />
  );
}

function ApprovalCard({ r }: { r: ShopApprovalRow }) {
  const late = r.status === 'PENDING' && hoursSince(r.submittedAt) >= OVERDUE_HOURS;
  return (
    <Card onPress={() => router.push(`/admin/shop-approvals/${r.id}`)} style={{ gap: 6 }}>
      <T variant="subtitle" numberOfLines={1}>
        {r.shopName}
      </T>
      <Row wrap gap={6}>
        <Badge label={APPROVAL_TYPE[r.type]} tone={r.type === 'REGISTER' ? 'primary' : 'info'} />
        <Badge label={APPROVAL_STATUS[r.status].label} tone={APPROVAL_STATUS[r.status].tone} />
        <T variant="caption">v{r.version}</T>
      </Row>
      <T variant="caption" numberOfLines={1}>
        {r.ownerName} · {r.ownerEmail}
      </T>
      <View>
        {r.status === 'PENDING' ? (
          <T variant="caption" color={late ? colors.danger : colors.text} bold>
            Đã chờ {waited(r.submittedAt)} · nộp {formatDateTime(r.submittedAt)}
          </T>
        ) : (
          <T variant="caption">{r.decidedAt ? `Quyết lúc ${formatDateTime(r.decidedAt)}` : '—'}</T>
        )}
      </View>
    </Card>
  );
}
