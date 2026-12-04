import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Avatar,
  Badge,
  Button,
  Field,
  InfoRow,
  Ionicons,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { PERMISSION_HINTS, PERMISSION_LABELS, USER_STATUS } from '@/features/admin/labels';
import { ReasonSheet } from '@/components/reason-sheet';
import type { AdminUserDetail } from '@/lib/admin-types';
import { API, api, ApiError, refreshSession } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import type { Permission } from '@/lib/types';
import { colors, radius } from '@/theme';

const REASON_MAX = 500;
const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as Permission[];
const userKey = (id: string) => ['admin', 'users', 'detail', id] as const;

/** Chi tiết một người dùng: thông tin, bộ quyền, khóa/mở khóa (SYSTEM) */
export default function UserDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const me = useCurrentUser();
  const query = useQuery({
    queryKey: userKey(id),
    queryFn: () => api<AdminUserDetail>(`${API.user}/admin/users/${id}`),
  });
  return (
    <RequirePermission any={['SYSTEM']}>
      <Stack.Screen options={{ title: query.data?.fullName ?? 'Người dùng' }} />
      <QueryView query={query}>
        {(u) => {
          const isMe = me?.id === u.id;
          return (
            <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
              <Row>
                <Avatar name={u.fullName} size={52} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="subtitle">{u.fullName}</T>
                  <Badge label={USER_STATUS[u.status].label} tone={USER_STATUS[u.status].tone} />
                </View>
              </Row>
              <Section title="Thông tin">
                <InfoRow label="Email" value={u.email} />
                <InfoRow label="Số điện thoại" value={u.phone ?? 'Chưa có'} />
                <InfoRow label="Đăng ký" value={formatDate(u.createdAt)} />
                <InfoRow
                  label="Đăng nhập gần nhất"
                  value={u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Chưa đăng nhập'}
                />
                <InfoRow
                  label="Đang đăng nhập"
                  value={u.activeSessions > 0 ? `${u.activeSessions} thiết bị` : 'Không có'}
                />
                <InfoRow
                  label="Đăng nhập Google"
                  value={u.hasGoogle ? 'Đã liên kết' : 'Chưa liên kết'}
                />
              </Section>
              {u.status === 'LOCKED' && u.lockReason ? (
                <View
                  style={{
                    backgroundColor: colors.dangerSoft,
                    padding: 12,
                    borderRadius: radius.card,
                  }}
                >
                  <T color={colors.danger}>Lý do khóa: {u.lockReason}</T>
                </View>
              ) : null}
              <PermissionsForm user={u} isMe={isMe} />
              <LockSection user={u} isMe={isMe} />
            </Screen>
          );
        }}
      </QueryView>
    </RequirePermission>
  );
}

/** Sau khi đổi: cập nhật chi tiết và danh sách */
function useApplyResult() {
  const qc = useQueryClient();
  return (result: AdminUserDetail) => {
    qc.setQueryData(userKey(result.id), result);
    void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
  };
}

function PermissionsForm({ user, isMe }: { user: AdminUserDetail; isMe: boolean }) {
  const apply = useApplyResult();
  const [perms, setPerms] = useState<Permission[]>(user.permissions);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPerms(user.permissions);
    setReason('');
    setError(null);
  }, [user.id, user.permissions]);

  const changed =
    perms.length !== user.permissions.length || perms.some((p) => !user.permissions.includes(p));
  const removing = user.permissions.some((p) => !perms.includes(p));

  async function save() {
    const text = reason.trim();
    if (!text) return setError('Vui lòng nhập lý do.');
    if (text.length > REASON_MAX) return setError(`Lý do tối đa ${REASON_MAX} ký tự.`);
    setBusy(true);
    try {
      const result = await api<AdminUserDetail>(`${API.user}/admin/users/${user.id}/permissions`, {
        method: 'PUT',
        body: { permissions: ALL_PERMISSIONS.filter((p) => perms.includes(p)), reason: text },
      });
      apply(result);
      notify('Đã lưu bộ quyền.');
      // Đổi quyền của chính mình: lấy vé mới để menu quản trị cập nhật ngay
      if (isMe) void refreshSession();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CANNOT_REMOVE_OWN_SYSTEM') {
        setError(e.message);
        setPerms((cur) => (cur.includes('SYSTEM') ? cur : [...cur, 'SYSTEM']));
      } else if (e instanceof ApiError && e.fields?.reason) {
        setError(e.fields.reason);
      } else {
        notifyError(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Bộ quyền quản trị">
      {ALL_PERMISSIONS.map((p) => {
        const locked = isMe && p === 'SYSTEM';
        const on = perms.includes(p);
        return (
          <Pressable
            key={p}
            disabled={locked || busy}
            onPress={() => setPerms((cur) => (on ? cur.filter((x) => x !== p) : [...cur, p]))}
            style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, opacity: locked ? 0.6 : 1 }}
          >
            <Ionicons
              name={on ? 'checkbox' : 'square-outline'}
              size={22}
              color={on ? colors.primary : colors.muted}
            />
            <View style={{ flex: 1 }}>
              <T bold>{PERMISSION_LABELS[p]}</T>
              <T variant="caption">
                {locked ? 'Bạn không thể tự bỏ quyền Hệ thống của mình' : PERMISSION_HINTS[p]}
              </T>
            </View>
          </Pressable>
        );
      })}
      {changed ? (
        <View style={{ gap: 8 }}>
          {removing ? (
            <T variant="caption" color={colors.warning}>
              Bỏ bớt quyền sẽ đăng xuất người này ở mọi nơi. Vé đăng nhập hiện tại còn hiệu lực tối
              đa 15 phút.
            </T>
          ) : null}
          <Field
            label="Lý do"
            value={reason}
            multiline
            maxLength={REASON_MAX}
            placeholder="Ví dụ: Thêm người kiểm duyệt shop"
            error={error ?? undefined}
            onChangeText={(v) => {
              setReason(v);
              setError(null);
            }}
          />
        </View>
      ) : error ? (
        <T color={colors.danger}>{error}</T>
      ) : null}
      <Row>
        {changed ? (
          <Button
            title="Hoàn tác"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setPerms(user.permissions);
              setReason('');
              setError(null);
            }}
          />
        ) : null}
        <Button
          title="Lưu bộ quyền"
          flex
          disabled={!changed}
          loading={busy}
          onPress={() => void save()}
        />
      </Row>
    </Section>
  );
}

function LockSection({ user, isMe }: { user: AdminUserDetail; isMe: boolean }) {
  const apply = useApplyResult();
  const qc = useQueryClient();
  const locked = user.status === 'LOCKED';
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(text: string) {
    setBusy(true);
    try {
      const result = await api<AdminUserDetail>(
        `${API.user}/admin/users/${user.id}/${locked ? 'unlock' : 'lock'}`,
        {
          method: 'POST',
          body: { reason: text },
        },
      );
      apply(result);
      notify(locked ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản.');
      setOpen(false);
    } catch (e) {
      if (
        e instanceof ApiError &&
        ['CANNOT_LOCK_SELF', 'ALREADY_LOCKED', 'NOT_LOCKED'].includes(e.code)
      ) {
        notifyError(e);
        setOpen(false);
        void qc.invalidateQueries({ queryKey: userKey(user.id) });
      } else if (e instanceof ApiError && e.fields?.reason) {
        setError(e.fields.reason);
      } else {
        notifyError(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={locked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}>
      <T variant="caption">
        {locked
          ? 'Người này đăng nhập lại được. Cần nhập lý do.'
          : 'Đăng xuất người này ở mọi nơi; khi đăng nhập sẽ thấy "Tài khoản đã bị khóa". Cần nhập lý do.'}
      </T>
      {isMe && !locked ? (
        <T muted>Bạn không thể tự khóa tài khoản của mình.</T>
      ) : (
        <Button
          title={locked ? 'Mở khóa tài khoản…' : 'Khóa tài khoản…'}
          icon={locked ? 'lock-open-outline' : 'lock-closed-outline'}
          variant={locked ? 'outline' : 'danger'}
          onPress={() => {
            setError(null);
            setOpen(true);
          }}
        />
      )}
      <ReasonSheet
        visible={open}
        title={`${locked ? 'Mở khóa' : 'Khóa'} tài khoản ${user.fullName}`}
        description={
          locked
            ? 'Tài khoản đã từng đăng nhập sẽ hoạt động lại ngay; tài khoản chưa xác minh email cần nhập mã như mới đăng ký.'
            : 'Mọi phiên đăng nhập của người này bị thu hồi ngay.'
        }
        required
        max={REASON_MAX}
        placeholder={locked ? 'Ví dụ: Đã xác minh lại chủ tài khoản' : 'Ví dụ: Spam đơn ảo'}
        okText={locked ? 'Xác nhận mở khóa' : 'Xác nhận khóa'}
        danger={!locked}
        loading={busy}
        error={error ?? undefined}
        onSubmit={(t) => void submit(t)}
        onClose={() => setOpen(false)}
      />
    </Section>
  );
}
