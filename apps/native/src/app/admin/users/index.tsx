import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RequirePermission } from '@/components/guards';
import { Avatar, Badge, Card, Row, T } from '@/components/ui';
import { PERMISSION_LABELS, USER_STATUS } from '@/features/admin/labels';
import { AdminList, FilterChips, SearchBar } from '@/features/admin/parts';
import { useDebounced } from '@/hooks/use-debounced';
import type { AdminUserRow, UserStatus } from '@/lib/admin-types';
import { API } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import type { Permission } from '@/lib/types';
import { View } from 'react-native';

/**
 * Quản trị › Người dùng và quyền (ACC-05, SYSTEM): bấm một người mở chi tiết: bộ quyền, khóa/mở khóa
 * (đều cần lý do, ghi nhật ký).
 */
export default function UsersScreen() {
  const me = useCurrentUser();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [permission, setPermission] = useState<Permission | ''>('');
  const q = useDebounced(search.trim());
  const filtered = !!(q || status || permission);
  return (
    <RequirePermission any={['SYSTEM']}>
      <Stack.Screen options={{ title: 'Người dùng và quyền' }} />
      <AdminList<AdminUserRow>
        queryKey={['admin', 'users']}
        path={`${API.user}/admin/users`}
        query={{
          q: q || undefined,
          status: status || undefined,
          permission: permission || undefined,
        }}
        keyOf={(u) => u.id}
        emptyIcon="people-outline"
        emptyTitle={filtered ? 'Không có người dùng khớp bộ lọc' : 'Chưa có người dùng'}
        emptyText={filtered ? 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.' : undefined}
        header={
          <>
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Tìm theo email hoặc họ tên"
            />
            <FilterChips
              value={status}
              onChange={setStatus}
              options={[
                { value: '' as const, label: 'Mọi trạng thái' },
                ...(Object.keys(USER_STATUS) as UserStatus[]).map((s) => ({
                  value: s,
                  label: USER_STATUS[s].label,
                })),
              ]}
            />
            <FilterChips
              value={permission}
              onChange={setPermission}
              options={[
                { value: '' as const, label: 'Mọi bộ quyền' },
                ...(Object.keys(PERMISSION_LABELS) as Permission[]).map((p) => ({
                  value: p,
                  label: PERMISSION_LABELS[p],
                })),
              ]}
            />
          </>
        }
        renderItem={(u) => (
          <Card onPress={() => router.push(`/admin/users/${u.id}`)}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Avatar name={u.fullName} size={40} />
              <View style={{ flex: 1, gap: 3 }}>
                <Row between>
                  <T bold numberOfLines={1} style={{ flex: 1 }}>
                    {u.fullName}
                    {me?.id === u.id ? ' (bạn)' : ''}
                  </T>
                  <Badge label={USER_STATUS[u.status].label} tone={USER_STATUS[u.status].tone} />
                </Row>
                <T variant="caption" numberOfLines={1}>
                  {u.email}
                </T>
                {u.permissions.length > 0 ? (
                  <Row wrap gap={4}>
                    {u.permissions.map((p) => (
                      <Badge key={p} label={PERMISSION_LABELS[p]} tone="primary" />
                    ))}
                  </Row>
                ) : null}
                <T variant="caption">
                  Đăng nhập: {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Chưa đăng nhập'} ·
                  Đăng ký {formatDate(u.createdAt)}
                </T>
              </View>
            </Row>
          </Card>
        )}
      />
    </RequirePermission>
  );
}
