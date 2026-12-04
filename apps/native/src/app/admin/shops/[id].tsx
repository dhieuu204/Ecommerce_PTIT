import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Img,
  InfoRow,
  Loading,
  notify,
  notifyError,
  Row,
  Screen,
  Section,
  StatTile,
  T,
} from '@/components/ui';
import { shortId } from '@/features/admin/labels';
import { ReasonSheet } from '@/components/reason-sheet';
import { useReasonLabels } from '@/hooks/use-reasons';
import { useShopOwners } from '@/features/admin/shop-owners';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { AdminShopDetail, AdminShopStatus, ShopViolations } from '@/lib/catalog-types';
import { formatDate, formatDateTime, formatNumber, maskAccount } from '@/lib/format';
import { colors, radius } from '@/theme';

type Action = 'SUSPEND' | 'RESTORE';
/** Chờ marketplace áp quyết định (nhận sự kiện) tối đa bao lâu trước khi báo "chưa thấy áp dụng" */
const APPLY_TIMEOUT_MS = 30_000;
/** Lý do khôi phục hay dùng (lý do đình chỉ do admin đặt ở nhóm SHOP_SUSPEND), giống web */
const RESTORE_REASONS = ['Shop đã khắc phục vi phạm', 'Đã xác minh lại thông tin shop'];

/**
 * Quản trị › Quản lý shop › Chi tiết (SHP-04): thông tin shop, số sản phẩm, lịch sử đình chỉ;
 * đình chỉ / khôi phục qua approval-service. Marketplace áp dụng qua sự kiện nên màn hình tải lại
 * tới khi trạng thái đổi.
 */
export default function ShopDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission any={['MODERATION']}>
      <ShopDetail shopId={id} />
    </RequirePermission>
  );
}

function ShopDetail({ shopId }: { shopId: string }) {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const owners = useShopOwners();
  const [pending, setPending] = useState<{ expect: AdminShopStatus; since: number } | null>(null);
  const [slow, setSlow] = useState(false);
  const [dialog, setDialog] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suspendReasons = useReasonLabels('SHOP_SUSPEND');

  const shop = useQuery({
    queryKey: ['admin', 'shops', 'detail', shopId],
    queryFn: () => api<AdminShopDetail>(`${API.market}/admin/shops/${shopId}`),
    refetchInterval: pending ? 1500 : false,
  });
  const violations = useQuery({
    queryKey: ['admin', 'shops', 'violations', shopId],
    queryFn: () => api<ShopViolations>(`${API.approval}/admin/shops/${shopId}/violations`),
  });

  // Trạng thái đã đổi đúng như quyết định: báo xong
  useEffect(() => {
    if (!pending || !shop.data) return;
    if (shop.data.status === pending.expect) {
      setPending(null);
      setSlow(false);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] });
      notify(
        pending.expect === 'SUSPENDED'
          ? 'Đã đình chỉ shop: hàng của shop đã ẩn khỏi sàn.'
          : 'Đã khôi phục shop: hàng của shop hiện lại trên sàn.',
      );
    }
  }, [shop.data, pending, queryClient]);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(
      () => setSlow(true),
      Math.max(0, pending.since + APPLY_TIMEOUT_MS - Date.now()),
    );
    return () => clearTimeout(t);
  }, [pending]);

  if (shop.isPending) return <Loading />;
  if (shop.isError) {
    const notFound = shop.error instanceof ApiError && shop.error.status === 404;
    return notFound ? (
      <EmptyState
        icon="storefront-outline"
        title="Không tìm thấy shop"
        description="Shop không có hoặc chưa được duyệt."
        action={
          <Button title="Về danh sách shop" variant="outline" onPress={() => router.back()} />
        }
      />
    ) : (
      <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
    );
  }

  const s = shop.data;
  const owner = owners.data?.get(s.id);
  const isOwner = !!user && user.id === s.ownerId;
  const suspended = s.status === 'SUSPENDED';
  const action: Action = suspended ? 'RESTORE' : 'SUSPEND';

  async function submit(reason: string) {
    if (!dialog) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<ShopViolations>(
        `${API.approval}/admin/shops/${s.id}/${dialog === 'SUSPEND' ? 'suspend' : 'restore'}`,
        { method: 'POST', body: { reason } },
      );
      queryClient.setQueryData(['admin', 'shops', 'violations', s.id], result);
      setPending({ expect: dialog === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE', since: Date.now() });
      setSlow(false);
      setDialog(null);
      void shop.refetch();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'SELF_MODERATION_FORBIDDEN') return setError(e.message);
        if (e.code === 'ALREADY_SUSPENDED' || e.code === 'NOT_SUSPENDED') {
          notify(e.message);
          setDialog(null);
          void shop.refetch();
          void violations.refetch();
          return;
        }
        if (e.fields.reason) return setError(e.fields.reason);
      }
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      onRefresh={() => {
        void shop.refetch();
        void violations.refetch();
      }}
      refreshing={shop.isRefetching}
    >
      <Stack.Screen options={{ title: s.name }} />
      <Card style={{ gap: 8 }}>
        <Row>
          <Img uri={s.logoUrl} size={56} style={{ borderRadius: radius.sm }} />
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="subtitle">{s.name}</T>
            <Row wrap gap={6}>
              <Badge
                label={suspended ? 'Bị đình chỉ' : 'Đang hoạt động'}
                tone={suspended ? 'danger' : 'success'}
              />
              <T variant="caption">{shortId(s.id)}</T>
            </Row>
            <T variant="caption">
              Duyệt {formatDate(s.approvedAt) || '—'} · {formatNumber(s.productCount)} sản phẩm
            </T>
          </View>
        </Row>
        <Row>
          <Button
            title="Trang shop"
            icon="open-outline"
            variant="secondary"
            small
            flex
            onPress={() => router.push(`/shop/${s.id}`)}
          />
          <Button
            title={action === 'SUSPEND' ? 'Đình chỉ shop' : 'Khôi phục shop'}
            icon={action === 'SUSPEND' ? 'warning-outline' : 'refresh'}
            variant={action === 'SUSPEND' ? 'danger' : 'primary'}
            small
            flex
            disabled={isOwner || !!pending}
            onPress={() => setDialog(action)}
          />
        </Row>
        {isOwner ? (
          <T variant="caption">Đây là shop của bạn: nhờ một admin kiểm duyệt khác xử lý.</T>
        ) : null}
      </Card>

      {pending ? (
        <Card style={{ gap: 6, backgroundColor: slow ? colors.warningSoft : colors.infoSoft }}>
          <T bold>
            {slow ? 'Quyết định đã lưu, chưa thấy áp dụng' : 'Đã gửi quyết định, đang áp dụng…'}
          </T>
          <T variant="caption">
            {slow
              ? 'Sàn sẽ áp dụng khi nhận được quyết định (thường vài giây). Bạn có thể tải lại sau.'
              : pending.expect === 'SUSPENDED'
                ? 'Đang ẩn hàng của shop khỏi sàn.'
                : 'Đang hiện lại hàng của shop trên sàn.'}
          </T>
          {slow ? (
            <Button
              title="Kiểm tra lại"
              variant="outline"
              small
              onPress={() => {
                setSlow(false);
                setPending({ ...pending, since: Date.now() });
              }}
            />
          ) : null}
        </Card>
      ) : null}

      {suspended && !pending ? (
        <Card style={{ gap: 4, backgroundColor: colors.dangerSoft }}>
          <T bold color={colors.danger}>
            Shop đang bị đình chỉ
          </T>
          {s.suspendReason ? <T>Lý do: {s.suspendReason}</T> : null}
          <T variant="caption">
            Hàng của shop đang ẩn khỏi sàn; seller vẫn sửa được sản phẩm, tồn kho và voucher.
            {s.moderatedAt ? ` Áp dụng lúc ${formatDateTime(s.moderatedAt)}.` : ''}
          </T>
        </Card>
      ) : null}

      <Row wrap>
        <StatTile label="Đang bán" value={formatNumber(s.productCounts.ACTIVE)} tone="success" />
        <StatTile label="Đã ẩn" value={formatNumber(s.productCounts.HIDDEN)} />
        <StatTile label="Bị gỡ" value={formatNumber(s.productCounts.REMOVED)} tone="danger" />
        <StatTile label="Tổng sản phẩm" value={formatNumber(s.productCount)} />
      </Row>
      {suspended && s.productCounts.ACTIVE > 0 ? (
        <T variant="caption">Sản phẩm "Đang bán" của shop bị đình chỉ vẫn tạm ẩn với người mua.</T>
      ) : null}

      <Section title="Thông tin shop">
        <InfoRow label="Mô tả" value={s.description || '—'} />
        <InfoRow label="SĐT shop" value={s.phone || '—'} />
        <InfoRow label="Lấy hàng" value={s.pickupAddress || '—'} />
        <InfoRow
          label="Ngân hàng"
          value={
            s.bankAccount
              ? `${s.bankAccount.bankName} · ${maskAccount(s.bankAccount.accountNumber)} · ${s.bankAccount.accountName}`
              : '—'
          }
        />
        <InfoRow label="Ngày duyệt" value={formatDateTime(s.approvedAt) || '—'} />
        <T variant="caption">Số tài khoản chỉ hiện 4 số cuối. Số đầy đủ xem ở hồ sơ duyệt shop.</T>
      </Section>

      <Section title="Chủ shop">
        <T bold>{owner?.ownerName ?? 'Chưa rõ tên'}</T>
        {owner ? <T muted>{owner.ownerEmail}</T> : null}
        <T variant="caption">Mã: {s.ownerId}</T>
        {owner ? (
          <Button
            title="Xem hồ sơ mở shop"
            variant="ghost"
            small
            onPress={() => router.push(`/admin/shop-approvals/${owner.approvalId}`)}
          />
        ) : null}
      </Section>

      <Section title="Lịch sử đình chỉ">
        {violations.isPending ? (
          <Loading full={false} />
        ) : violations.isError ? (
          <ErrorState error={violations.error} onRetry={() => void violations.refetch()} />
        ) : violations.data.items.length === 0 ? (
          <T muted>Shop chưa từng bị đình chỉ.</T>
        ) : (
          violations.data.items.map((v) => (
            <View
              key={v.id}
              style={{
                gap: 2,
                borderLeftWidth: 3,
                paddingLeft: 8,
                borderLeftColor: v.action === 'SUSPEND' ? colors.danger : colors.success,
              }}
            >
              <T bold color={v.action === 'SUSPEND' ? colors.danger : colors.success}>
                {v.action === 'SUSPEND' ? 'Đình chỉ' : 'Khôi phục'}
              </T>
              <T>"{v.reason}"</T>
              <T variant="caption">
                {v.decidedByName} · {formatDateTime(v.createdAt)}
              </T>
            </View>
          ))
        )}
      </Section>

      <ReasonSheet
        visible={!!dialog}
        title={`${dialog === 'SUSPEND' ? 'Đình chỉ shop' : 'Khôi phục shop'} "${s.name}"`}
        description={
          dialog === 'SUSPEND'
            ? 'Hàng của shop biến mất khỏi tìm kiếm, trang sản phẩm không mở được, dòng giỏ của người mua thành "Không còn bán". Seller vẫn vào Kênh người bán sửa hàng và thấy lý do bạn ghi.'
            : 'Hàng đang bán của shop hiện lại trên sàn ngay khi áp dụng.'
        }
        required
        min={5}
        max={500}
        placeholder={
          dialog === 'SUSPEND' ? 'Seller sẽ đọc lý do này.' : 'Ví dụ: Shop đã khắc phục vi phạm'
        }
        quick={dialog === 'SUSPEND' ? suspendReasons : dialog ? RESTORE_REASONS : undefined}
        okText={dialog === 'SUSPEND' ? 'Đình chỉ' : 'Khôi phục'}
        danger={dialog === 'SUSPEND'}
        loading={busy}
        error={error}
        onSubmit={(reason) => void submit(reason)}
        onClose={() => setDialog(null)}
      />
    </Screen>
  );
}
