import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Ionicons,
  Img,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
  type IconName,
} from '@/components/ui';
import { EvidenceGallery } from '@/components/private-image';
import { decisionLabel, REPORT_STATUS, REPORT_TARGET_LABEL } from '@/features/admin/moderation';
import { ReasonSheet } from '@/components/reason-sheet';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import type { AdminReportDetail, ReportDecision } from '@/lib/moderation-types';
import { colors, radius } from '@/theme';

/** Chi tiết báo cáo: bằng chứng, báo cáo khác của cùng đối tượng, lịch sử xử lý, xử lý / khôi phục */
export default function ViolationReportDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const key = ['admin', 'violation-reports', 'detail', id];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<AdminReportDetail>(`${API.approval}/admin/reports/${id}`),
  });
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen
        options={{ title: detail.data ? REPORT_TARGET_LABEL[detail.data.targetType] : 'Báo cáo' }}
      />
      <QueryView query={detail}>
        {(r) => (
          <Detail
            r={r}
            queryKey={key}
            refetch={() => void detail.refetch()}
            refreshing={detail.isRefetching}
          />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function Detail({
  r,
  queryKey,
  refetch,
  refreshing,
}: {
  r: AdminReportDetail;
  queryKey: unknown[];
  refetch: () => void;
  refreshing: boolean;
}) {
  const me = useCurrentUser();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<'resolve' | 'restore' | null>(null);
  const [decision, setDecision] = useState<ReportDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const isOwner = r.ownerId === me?.id;
  const isProduct = r.targetType === 'PRODUCT';

  async function resolve(reason: string) {
    if (!decision) return notify('Chọn một cách xử lý.');
    setBusy(true);
    try {
      const d = await api<AdminReportDetail>(`${API.approval}/admin/reports/${r.id}/resolve`, {
        method: 'POST',
        body: { decision, reason },
      });
      qc.setQueryData(queryKey, d);
      void qc.invalidateQueries({ queryKey: ['admin', 'violation-reports'] });
      notify(
        decision === 'DISMISS'
          ? 'Đã bác báo cáo.'
          : decision === 'REMOVE_PRODUCT'
            ? 'Đã xử lý: sản phẩm được gỡ khỏi sàn, seller nhận thông báo kèm lý do.'
            : 'Đã xử lý: shop bị đình chỉ, hàng của shop ẩn khỏi sàn.',
      );
      setDialog(null);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  async function restore(reason: string) {
    setBusy(true);
    try {
      await api(`${API.approval}/admin/products/${r.targetId}/restore`, {
        method: 'POST',
        body: { reason },
      });
      void qc.invalidateQueries({ queryKey: ['admin', 'violation-reports'] });
      notify('Đã khôi phục: sản phẩm về trạng thái ẩn, seller tự bật bán lại.');
      setDialog(null);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  const others = r.pendingCount > 1 ? ` (và ${r.pendingCount - 1} báo cáo khác đang chờ)` : '';
  const options: Array<{
    value: ReportDecision;
    title: string;
    text: string;
    icon: IconName;
    danger: boolean;
  }> = [
    ...(isProduct
      ? [
          {
            value: 'REMOVE_PRODUCT' as const,
            title: 'Gỡ sản phẩm',
            icon: 'cube-outline' as const,
            danger: true,
            text: r.removed
              ? 'Sản phẩm đã bị gỡ từ trước: chỉ đánh dấu báo cáo đã xử lý.'
              : 'Sản phẩm biến mất khỏi sàn; seller sửa được nhưng không tự bật bán lại.',
          },
        ]
      : []),
    {
      value: 'SUSPEND_SHOP',
      title: 'Đình chỉ shop',
      icon: 'ban-outline',
      danger: true,
      text: r.suspended
        ? 'Shop đang bị đình chỉ: chỉ đánh dấu báo cáo đã xử lý.'
        : 'Mọi hàng của shop ẩn khỏi sàn, đơn chưa giao bị hủy và hoàn tiền.',
    },
    {
      value: 'DISMISS',
      title: 'Bác báo cáo',
      icon: 'shield-checkmark-outline',
      danger: false,
      text: 'Không thấy vi phạm, không có biện pháp nào.',
    },
  ];

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <Card style={{ gap: 8 }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Img uri={r.targetImage} size={60} style={{ borderRadius: radius.sm }} />
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="subtitle">{r.targetName}</T>
            <T variant="caption">
              {REPORT_TARGET_LABEL[r.targetType]} · {r.reasonLabel || r.reason} · gửi{' '}
              {formatDateTime(r.createdAt)}
            </T>
            <Row wrap gap={6}>
              <Badge label={REPORT_STATUS[r.status].label} tone={REPORT_STATUS[r.status].tone} />
              {r.removed ? <Badge label="Sản phẩm đang bị gỡ" tone="danger" /> : null}
              {r.suspended ? <Badge label="Shop đang bị đình chỉ" tone="danger" /> : null}
              {r.pendingCount > 0 ? (
                <Badge label={`${r.pendingCount} báo cáo đang chờ`} tone="warning" />
              ) : null}
            </Row>
          </View>
        </Row>
        <Row wrap>
          <Button
            title="Xem shop"
            icon="storefront-outline"
            variant="secondary"
            small
            onPress={() => router.push(`/admin/shops/${r.shopId}`)}
          />
          {isProduct && !r.removed ? (
            <Button
              title="Xem sản phẩm"
              icon="open-outline"
              variant="secondary"
              small
              onPress={() => router.push(`/product/${r.targetId}`)}
            />
          ) : null}
        </Row>
        {isOwner ? (
          <T color={colors.warning}>
            Bạn là chủ shop của đối tượng này nên không được tự xử lý. Nhờ một admin Kiểm duyệt
            khác.
          </T>
        ) : (
          <Row wrap>
            {isProduct && r.removed ? (
              <Button
                title="Khôi phục sản phẩm"
                icon="refresh"
                variant="outline"
                onPress={() => setDialog('restore')}
              />
            ) : null}
            {r.status === 'PENDING' ? (
              <Button
                title="Xử lý báo cáo"
                icon="warning-outline"
                onPress={() => {
                  setDecision(null);
                  setDialog('resolve');
                }}
              />
            ) : null}
          </Row>
        )}
      </Card>

      <Section title={`Người báo cáo: ${r.reporter.name}`}>
        <T>{r.note || '(Không ghi mô tả)'}</T>
        <EvidenceGallery keys={r.images} empty="Không gửi kèm ảnh." size={88} />
        {r.status !== 'PENDING' ? (
          <View style={{ gap: 2, marginTop: 4 }}>
            <T variant="caption">
              {r.status === 'RESOLVED' ? 'Đã xử lý' : 'Đã bác'} · {r.handledByName} ·{' '}
              {formatDateTime(r.handledAt)}
            </T>
            {r.adminNote ? <T>{r.adminNote}</T> : null}
          </View>
        ) : null}
      </Section>

      <Section title={`Báo cáo khác về ${isProduct ? 'sản phẩm' : 'shop'} này`}>
        {r.others.length === 0 ? (
          <T muted>Chưa có báo cáo nào khác.</T>
        ) : (
          r.others.map((o) => (
            <Pressable
              key={o.id}
              onPress={() => router.push(`/admin/violation-reports/${o.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}
            >
              <View style={{ flex: 1 }}>
                <T>{o.reporter.name}</T>
                <T variant="caption">
                  {o.reasonLabel || o.reason} · {formatDateTime(o.createdAt)}
                </T>
              </View>
              <Badge label={REPORT_STATUS[o.status].label} tone={REPORT_STATUS[o.status].tone} />
            </Pressable>
          ))
        )}
      </Section>

      <Section title="Lịch sử xử lý">
        {r.history.length === 0 ? (
          <T muted>Chưa có quyết định nào.</T>
        ) : (
          r.history.map((h) => (
            <View
              key={h.id}
              style={{
                borderLeftWidth: 3,
                paddingLeft: 8,
                gap: 2,
                borderLeftColor: h.action !== 'RESTORE' ? colors.danger : colors.success,
              }}
            >
              <T bold>{decisionLabel(h)}</T>
              <T>{h.reason}</T>
              <T variant="caption">
                {formatDateTime(h.createdAt)} · {h.decidedByName}
              </T>
            </View>
          ))
        )}
      </Section>

      <ReasonSheet
        visible={dialog === 'resolve'}
        title="Xử lý báo cáo"
        description={`Áp cho báo cáo này${others}. Lý do được ghi nhật ký; seller đọc khi bị gỡ/đình chỉ, người báo cáo đọc ở trang của họ.`}
        required
        min={5}
        max={500}
        placeholder="Ví dụ: ảnh cho thấy tem nhãn giả, shop không chứng minh được nguồn gốc..."
        danger={!!decision && decision !== 'DISMISS'}
        loading={busy}
        onSubmit={(reason) => void resolve(reason)}
        onClose={() => setDialog(null)}
      >
        <View style={{ gap: 6 }}>
          {options.map((o) => {
            const active = decision === o.value;
            return (
              <Pressable
                key={o.value}
                onPress={() => setDecision(o.value)}
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  padding: 10,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.primarySoft : colors.card,
                }}
              >
                <Ionicons
                  name={o.icon}
                  size={18}
                  color={o.danger ? colors.danger : colors.success}
                />
                <View style={{ flex: 1 }}>
                  <T bold>{o.title}</T>
                  <T variant="caption">{o.text}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ReasonSheet>

      <ReasonSheet
        visible={dialog === 'restore'}
        title="Khôi phục sản phẩm"
        description={`"${r.targetName}" về trạng thái ẩn; seller kiểm tra rồi tự bật bán lại. Seller nhận thông báo.`}
        required
        min={5}
        max={500}
        placeholder="Ví dụ: shop đã gửi hóa đơn nhập hàng chính hãng..."
        okText="Khôi phục"
        loading={busy}
        onSubmit={(reason) => void restore(reason)}
        onClose={() => setDialog(null)}
      />
    </Screen>
  );
}
