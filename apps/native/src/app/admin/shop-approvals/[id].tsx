import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Divider,
  Img,
  InfoRow,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { APPROVAL_STATUS, APPROVAL_TYPE, waited } from '@/features/admin/labels';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import type { ShopApprovalDetail } from '@/lib/admin-types';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime, maskAccount } from '@/lib/format';
import type { BankAccount } from '@/lib/types';
import { colors, radius } from '@/theme';

const detailKey = (id: string) => ['admin', 'shop-approvals', 'detail', id] as const;

/**
 * Quản trị › Duyệt shop › Chi tiết hồ sơ (SHP-02).
 * Admin là chủ shop thì không được tự duyệt (backend trả 403 SELF_APPROVAL_FORBIDDEN).
 */
export default function ShopApprovalDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({
    queryKey: detailKey(id),
    queryFn: () => api<ShopApprovalDetail>(`${API.approval}/admin/shop-approvals/${id}`),
  });
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen options={{ title: query.data?.shopName ?? 'Chi tiết hồ sơ' }} />
      <QueryView query={query}>
        {(a) => (
          <Detail a={a} refetch={() => void query.refetch()} refreshing={query.isRefetching} />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function BankText({ b, masked }: { b: BankAccount; masked: boolean }) {
  return (
    <T style={{ flex: 1, textAlign: 'right' }}>
      {b.bankName} · {masked ? maskAccount(b.accountNumber) : b.accountNumber} · {b.accountName}
    </T>
  );
}

function Detail({
  a,
  refetch,
  refreshing,
}: {
  a: ShopApprovalDetail;
  refetch: () => void;
  refreshing: boolean;
}) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [selfBlocked, setSelfBlocked] = useState(false);
  const [mode, setMode] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rejectReasons = useReasonLabels('SHOP_REJECT');
  const isOwner = selfBlocked || (!!user && a.ownerId === user.id);
  const latest = a.history[0];
  const d = a.data;
  const p = d.pickupAddress;

  async function submit(reason: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<ShopApprovalDetail>(
        `${API.approval}/admin/shop-approvals/${a.id}/decision`,
        {
          method: 'POST',
          body: { decision: mode, ...(reason ? { reason } : {}) },
        },
      );
      queryClient.setQueryData(detailKey(a.id), result);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'shop-approvals'] });
      notify(mode === 'APPROVE' ? 'Đã duyệt hồ sơ.' : 'Đã từ chối hồ sơ.');
      setMode(null);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'SELF_APPROVAL_FORBIDDEN') {
          notify(e.message);
          setMode(null);
          setSelfBlocked(true);
          return;
        }
        if (e.code === 'ALREADY_DECIDED' || e.code === 'APPLICATION_REPLACED') {
          notify(e.message);
          setMode(null);
          void queryClient.invalidateQueries({ queryKey: ['admin', 'shop-approvals'] });
          return;
        }
        if (e.fields.reason) return setError(e.fields.reason);
      }
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  const showDecision = a.status === 'PENDING' && !isOwner;

  return (
    <Screen
      onRefresh={refetch}
      refreshing={refreshing}
      footer={
        showDecision ? (
          <View style={{ gap: 6 }}>
            <T variant="caption" center>
              Duyệt hay từ chối đều được ghi nhật ký (ai, lúc nào, lý do).
            </T>
            <Row>
              <Button
                title="Từ chối"
                icon="close"
                variant="outline"
                flex
                onPress={() => setMode('REJECT')}
              />
              <Button
                title="Duyệt hồ sơ"
                icon="checkmark"
                flex
                onPress={() => setMode('APPROVE')}
              />
            </Row>
          </View>
        ) : undefined
      }
    >
      <Card style={{ gap: 6 }}>
        <Row wrap gap={6}>
          <Badge label={APPROVAL_TYPE[a.type]} tone={a.type === 'REGISTER' ? 'primary' : 'info'} />
          <T variant="caption">Phiên bản {a.version}</T>
          <Badge label={APPROVAL_STATUS[a.status].label} tone={APPROVAL_STATUS[a.status].tone} />
        </Row>
        <T variant="caption">
          Nộp lúc {formatDateTime(a.submittedAt)}
          {a.status === 'PENDING' ? ` · đã chờ ${waited(a.submittedAt)}` : ''}
        </T>
      </Card>

      {a.status === 'PENDING' && isOwner ? (
        <Card style={{ backgroundColor: colors.warningSoft }}>
          <T color={colors.warning}>
            Bạn không thể tự duyệt hoặc từ chối hồ sơ shop của chính mình. Hãy nhờ một admin kiểm
            duyệt khác xử lý.
          </T>
        </Card>
      ) : null}

      {a.status === 'REPLACED' && latest && latest.id !== a.id ? (
        <Card style={{ gap: 8 }}>
          <T>Shop đã nộp phiên bản mới hơn (v{latest.version}), bản này không duyệt được nữa.</T>
          <Button
            title={`Xem bản v${latest.version}`}
            variant="outline"
            small
            onPress={() => router.replace(`/admin/shop-approvals/${latest.id}`)}
          />
        </Card>
      ) : null}

      {a.status === 'APPROVED' || a.status === 'REJECTED' ? (
        <Card
          style={{
            gap: 4,
            backgroundColor: a.status === 'APPROVED' ? colors.successSoft : colors.dangerSoft,
          }}
        >
          <T bold color={a.status === 'APPROVED' ? colors.success : colors.danger}>
            {a.status === 'APPROVED' ? 'Đã duyệt' : 'Đã từ chối'}
            {a.decidedByName ? ` bởi ${a.decidedByName}` : ''}
          </T>
          {a.decidedAt ? <T variant="caption">{formatDateTime(a.decidedAt)}</T> : null}
          {a.reason ? <T>Lý do: {a.reason}</T> : null}
        </Card>
      ) : null}

      {a.type === 'CHANGE' && a.change ? (
        <Section title="Phần muốn đổi">
          <T variant="caption">So sánh thông tin shop đang dùng với giá trị mới.</T>
          {a.change.fields.includes('name') ? (
            <View style={{ gap: 4 }}>
              <T variant="label">Tên shop</T>
              <InfoRow label="Hiện tại" value={a.change.old.name ?? '—'} />
              <InfoRow label="Muốn đổi thành" value={d.name} bold />
            </View>
          ) : null}
          {a.change.fields.includes('bankAccount') ? (
            <View style={{ gap: 4 }}>
              <T variant="label">Tài khoản ngân hàng</T>
              <InfoRow
                label="Hiện tại"
                value={
                  a.change.old.bankAccount ? <BankText b={a.change.old.bankAccount} masked /> : '—'
                }
              />
              <InfoRow
                label="Muốn đổi thành"
                value={<BankText b={d.bankAccount} masked={false} />}
              />
            </View>
          ) : null}
        </Section>
      ) : null}

      <Section title="Hồ sơ đầy đủ">
        <T variant="caption">
          {a.type === 'CHANGE'
            ? 'Thông tin shop sau khi đổi (bản chụp lúc nộp).'
            : 'Bản chụp lúc nộp.'}
        </T>
        <Row>
          <Img uri={d.logoUrl} size={64} style={{ borderRadius: radius.sm }} />
          <T variant="caption">{d.logoUrl ? '' : 'Chưa có logo'}</T>
        </Row>
        <InfoRow label="Tên shop" value={d.name} bold />
        <InfoRow label="Mô tả" value={d.description || '—'} />
        <InfoRow label="SĐT shop" value={d.phone || '—'} />
        <InfoRow
          label="Lấy hàng"
          value={`${p.street}, ${p.wardName}, ${p.districtName}, ${p.provinceName}`}
        />
        <InfoRow label="Ngân hàng" value={<BankText b={d.bankAccount} masked={false} />} />
        <T variant="caption">
          Số tài khoản hiện đầy đủ ở đây để admin đối chiếu tên chủ tài khoản với tên shop / chủ
          shop.
        </T>
      </Section>

      <Section title="Chủ shop">
        <T bold>{a.ownerName}</T>
        <T muted>{a.ownerEmail}</T>
      </Section>

      <Section title="Lịch sử phiên bản">
        {a.history.map((v, i) => (
          <View key={v.id}>
            {i > 0 ? <Divider style={{ marginBottom: 8 }} /> : null}
            <Card
              onPress={
                v.id === a.id ? undefined : () => router.replace(`/admin/shop-approvals/${v.id}`)
              }
              style={{
                padding: 6,
                backgroundColor: v.id === a.id ? colors.primarySoft : colors.card,
              }}
            >
              <T bold>
                v{v.version} · {APPROVAL_TYPE[v.type]}
              </T>
              <T variant="caption">
                {APPROVAL_STATUS[v.status].label} · {formatDateTime(v.decidedAt ?? v.submittedAt)}
              </T>
              {v.reason && v.status === 'REJECTED' ? <T variant="caption">{v.reason}</T> : null}
            </Card>
          </View>
        ))}
      </Section>

      <ReasonSheet
        visible={!!mode}
        title={`${mode === 'REJECT' ? 'Từ chối hồ sơ' : 'Duyệt hồ sơ'} "${a.shopName}" (v${a.version})`}
        description={
          mode === 'REJECT'
            ? 'Seller sẽ đọc lý do này để sửa và nộp lại. Viết rõ cần sửa gì.'
            : a.type === 'REGISTER'
              ? 'Shop sẽ chuyển sang "Đang hoạt động" và seller vào được Kênh người bán.'
              : 'Thông tin mới sẽ thay thông tin đang dùng của shop.'
        }
        label={mode === 'REJECT' ? 'Lý do từ chối' : 'Ghi chú'}
        required={mode === 'REJECT'}
        placeholder={mode === 'REJECT' ? 'Ví dụ: Logo không rõ tên shop…' : ''}
        quick={mode === 'REJECT' ? rejectReasons : undefined}
        okText={mode === 'REJECT' ? 'Từ chối' : 'Duyệt'}
        danger={mode === 'REJECT'}
        loading={busy}
        error={error}
        onSubmit={(reason) => void submit(reason)}
        onClose={() => setMode(null)}
      />
    </Screen>
  );
}
