import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Divider,
  ErrorState,
  InfoRow,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
  type IconName,
  MoneyRow,
} from '@/components/ui';
import { EvidenceGallery } from '@/components/private-image';
import {
  ReturnImagePicker,
  ReturnItemsList,
  ReturnStatusBadge,
  ReturnTimeline,
  StatementBox,
  type PickedImage,
} from '@/features/account/after-sales';
import { ORDERS_KEY, RETURNS_KEY } from '@/features/account/keys';
import { ConfirmSheet, RefundBadge } from '@/features/account/orders';
import { ShipmentPanel } from '@/features/account/shipment';
import type { ReturnRequest } from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';

/**
 * Tài khoản › Trả hàng › Chi tiết (RET-01..04, DIS-01): tình hình xử lý, hủy yêu cầu, khiếu nại khi shop từ
 * chối, tạo lại vận đơn trả, theo dõi kiện trả, tiền hoàn
 */
export default function ReturnDetailScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Chi tiết trả hàng' }} />
      <ReturnDetail />
    </RequireAuth>
  );
}

function ReturnDetail() {
  const { id: returnId } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = [...RETURNS_KEY, 'detail', returnId];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<ReturnRequest>(`${API.market}/returns/${returnId}`),
    refetchInterval: (q) =>
      q.state.data?.status === 'REFUNDING' || q.state.data?.shipment?.status === 'CREATING'
        ? 5000
        : false,
  });
  const [dialog, setDialog] = useState<null | 'CANCEL' | 'DISPUTE'>(null);
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) =>
      api<ReturnRequest>(`${API.market}/returns/${returnId}/${path}`, { method: 'POST', body }),
    onSuccess: (r, { path }) => {
      qc.setQueryData(key, r);
      void qc.invalidateQueries({ queryKey: RETURNS_KEY });
      void qc.invalidateQueries({ queryKey: ORDERS_KEY });
      notify(
        (
          {
            cancel: 'Đã hủy yêu cầu trả hàng.',
            dispute: 'Đã gửi khiếu nại, quản trị viên sẽ xem xét.',
            'shipment/retry': 'Đã tạo lại vận đơn trả hàng.',
          } as Record<string, string>
        )[path] ?? 'Đã cập nhật.',
      );
    },
    onError: (e) => {
      notify(e.message);
      void detail.refetch();
    },
  });

  if (detail.isPending) return <Loading />;
  if (detail.isError || !detail.data)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const r = detail.data;
  const busy = action.isPending;
  return (
    <Screen onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Row between>
        <Button
          title={`Đơn ${r.shopOrderCode}`}
          variant="ghost"
          small
          icon="receipt-outline"
          onPress={() => router.push(`/account/orders/${r.orderId}`)}
        />
        <ReturnStatusBadge status={r.status} />
      </Row>
      <BuyerStatus
        ret={r}
        busy={busy}
        onCancel={() => setDialog('CANCEL')}
        onDispute={() => setDialog('DISPUTE')}
        onRetry={() => action.mutate({ path: 'shipment/retry' })}
      />
      <ReturnBody ret={r} />
      <ConfirmSheet
        visible={dialog === 'CANCEL'}
        onClose={() => setDialog(null)}
        title="Hủy yêu cầu trả hàng?"
        description="Mỗi đơn chỉ gửi yêu cầu trả hàng một lần: đã hủy thì không gửi lại được, đơn hoàn tất ngay."
        confirmLabel="Hủy yêu cầu"
        onConfirm={() => action.mutateAsync({ path: 'cancel' })}
      />
      <DisputeSheet
        visible={dialog === 'DISPUTE'}
        onClose={() => setDialog(null)}
        onSubmit={(statement, images) =>
          action.mutateAsync({ path: 'dispute', body: { statement, images } })
        }
      />
    </Screen>
  );
}

type BarTone = 'info' | 'warn' | 'danger' | 'success' | 'muted';

/** Dải trên cùng: trạng thái hiện tại, hạn và việc cần làm */
function ActionBar({
  tone,
  icon,
  title,
  text,
  actions,
}: {
  tone: BarTone;
  icon: IconName;
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
}) {
  const fg = {
    info: colors.primary,
    warn: colors.warning,
    danger: colors.danger,
    success: colors.success,
    muted: colors.muted,
  }[tone];
  const bg = {
    info: colors.primarySoft,
    warn: colors.warningSoft,
    danger: colors.dangerSoft,
    success: colors.successSoft,
    muted: colors.neutralSoft,
  }[tone];
  return (
    <Section>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: radius.round,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={22} color={fg} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="subtitle">{title}</T>
          {text ? typeof text === 'string' ? <T muted>{text}</T> : text : null}
        </View>
      </Row>
      {actions ? <Row wrap>{actions}</Row> : null}
    </Section>
  );
}

function BuyerStatus({
  ret: r,
  busy,
  onCancel,
  onDispute,
  onRetry,
}: {
  ret: ReturnRequest;
  busy: boolean;
  onCancel: () => void;
  onDispute: () => void;
  onRetry: () => void;
}) {
  const cancelBtn = r.actions.canCancel ? (
    <Button title="Hủy yêu cầu" variant="outline" disabled={busy} onPress={onCancel} />
  ) : null;
  switch (r.status) {
    case 'REQUESTED':
      return (
        <ActionBar
          tone="info"
          icon="time-outline"
          title="Đã gửi yêu cầu, chờ shop trả lời"
          text={`Shop cần trả lời trước ${formatDateTime(r.deadline)}; quá hạn yêu cầu được tự chấp nhận.`}
          actions={cancelBtn}
        />
      );
    case 'REJECTED':
      return (
        <ActionBar
          tone="danger"
          icon="close-circle-outline"
          title="Shop từ chối yêu cầu trả hàng"
          text={
            r.actions.canDispute
              ? `Không đồng ý? Bạn khiếu nại để quản trị viên phân xử trước ${formatDateTime(r.deadline)}; quá hạn yêu cầu sẽ đóng.`
              : 'Đã hết hạn khiếu nại.'
          }
          actions={
            r.actions.canDispute ? (
              <Button title="Khiếu nại" icon="hammer-outline" disabled={busy} onPress={onDispute} />
            ) : null
          }
        />
      );
    case 'DISPUTED':
      return (
        <ActionBar
          tone="warn"
          icon="hammer-outline"
          title="Đang khiếu nại, chờ quản trị viên phân xử"
          text="Quản trị viên xem lời và ảnh của bạn và của shop rồi quyết định. Tiền của shop được giữ tới khi có kết quả."
        />
      );
    case 'SHIPPING_BACK': {
      const s = r.shipment?.status;
      if (s === 'CREATE_FAILED') {
        return (
          <ActionBar
            tone="danger"
            icon="warning-outline"
            title="GHN chưa nhận vận đơn trả hàng"
            text={r.shipment?.lastError ?? 'GHN từ chối tạo vận đơn.'}
            actions={
              <>
                {cancelBtn}
                {r.actions.canRetryShipment ? (
                  <Button title="Tạo lại vận đơn" icon="refresh" loading={busy} onPress={onRetry} />
                ) : null}
              </>
            }
          />
        );
      }
      if (s === 'PICKED')
        return (
          <ActionBar
            tone="info"
            icon="car-outline"
            title="GHN đã lấy hàng, đang chuyển về shop"
            text="Shop kiểm hàng khi nhận được rồi sàn hoàn tiền cho bạn."
          />
        );
      if (s === 'LOST')
        return (
          <ActionBar
            tone="warn"
            icon="warning-outline"
            title="GHN báo kiện trả gặp sự cố"
            text="Sàn đang xác minh với GHN. Nếu xác nhận thất lạc, bạn được hoàn đủ tiền."
          />
        );
      return (
        <ActionBar
          tone="info"
          icon="cube-outline"
          title="Shop đã chấp nhận, chuẩn bị hàng để GHN tới lấy"
          text={`Đóng gói hàng trả kèm phụ kiện. GHN tới lấy tại địa chỉ nhận hàng của đơn${r.deadline ? ` trước ${formatDateTime(r.deadline)}` : ''}; quá hạn chưa giao được cho GHN thì yêu cầu tự hủy.`}
          actions={cancelBtn}
        />
      );
    }
    case 'RECEIVED':
      return (
        <ActionBar
          tone="info"
          icon="cube-outline"
          title="Hàng trả đã về shop, shop đang kiểm hàng"
          text={`Shop kiểm xong trước ${formatDateTime(r.deadline)}; quá hạn sàn tự hoàn tiền cho bạn.`}
        />
      );
    case 'REFUNDING':
      return (
        <ActionBar
          tone="info"
          icon="time-outline"
          title={`Đang hoàn ${formatMoney(r.decidedRefund ?? 0)}`}
          text={
            r.refundStatus === 'NEEDS_MANUAL'
              ? 'Sàn đang chuyển khoản cho bạn, thường trong 1–2 ngày làm việc.'
              : 'Tiền về tài khoản thanh toán VNPay trong vài ngày làm việc tùy ngân hàng.'
          }
        />
      );
    case 'REFUNDED':
      return (
        <ActionBar
          tone="success"
          icon="checkmark-circle-outline"
          title={`Đã hoàn ${formatMoney(r.decidedRefund ?? 0)}`}
          text="Yêu cầu trả hàng đã xong."
        />
      );
    case 'CLOSED':
      return (
        <ActionBar
          tone="muted"
          icon="close-circle-outline"
          title="Yêu cầu đã đóng, không hoàn tiền"
          text="Xem lý do ở các bước đã qua bên dưới."
        />
      );
    default:
      return <ActionBar tone="muted" icon="close-circle-outline" title="Yêu cầu đã hủy" />;
  }
}

/** Nội dung yêu cầu trả hàng (giống ReturnBody bản web, góc nhìn người mua) */
function ReturnBody({ ret: r }: { ret: ReturnRequest }) {
  const decided = r.decidedRefund !== null;
  return (
    <>
      <Section title={`Món trả (${r.items.reduce((a, i) => a + i.quantity, 0)})`}>
        <ReturnItemsList items={r.items} />
      </Section>
      <Section title="Lý do và bằng chứng của bạn">
        <T bold>{r.reasonLabel || r.reason}</T>
        <T>{r.description}</T>
        <EvidenceGallery keys={r.images} />
        {r.disputeNote ? (
          <View style={{ gap: 6, marginTop: 6 }}>
            <T variant="label">Khiếu nại</T>
            <T>{r.disputeNote}</T>
            <EvidenceGallery keys={r.disputeImages} />
          </View>
        ) : null}
      </Section>
      {r.sellerNote || r.sellerImages.length > 0 ? (
        <Section
          title={
            r.disputeStage === 'GOODS_PROBLEM' ? 'Shop báo hàng trả về không đúng' : 'Lời của shop'
          }
        >
          {r.sellerNote ? <T>{r.sellerNote}</T> : null}
          <EvidenceGallery keys={r.sellerImages} />
        </Section>
      ) : null}
      {r.shipment ? (
        <Section title="Vận đơn trả hàng (bạn → shop)">
          <ShipmentPanel shipment={{ ...r.shipment, failedAttempts: 0 }} />
        </Section>
      ) : null}
      {r.history && r.history.length > 0 ? (
        <Section title="Các bước đã qua">
          <ReturnTimeline history={r.history} />
        </Section>
      ) : null}
      <Section title="Tiền hoàn" right={<RefundBadge status={r.refundStatus} />}>
        <MoneyRow
          label="Hoàn tối đa"
          hint="Số đã trả cho món trả, sau voucher"
          value={r.refundAmount}
        />
        {decided ? (
          <>
            <Divider />
            <MoneyRow
              label={r.decidedRefund! < r.refundAmount ? 'Hoàn một phần' : 'Hoàn cho người mua'}
              value={r.decidedRefund!}
              total
            />
          </>
        ) : null}
        <T variant="caption">
          Không hoàn phí vận chuyển chiều đi. Phí gửi trả do sàn chịu.
          {r.paymentMethod === 'COD'
            ? ' Đơn COD: sàn chuyển khoản vào tài khoản bên dưới.'
            : ' Hoàn về tài khoản đã thanh toán VNPay.'}
        </T>
        {r.platformCovers ? (
          <T variant="caption" color={colors.info}>
            Kiện trả bị thất lạc: sàn chịu khoản hoàn, shop không bị trừ tiền.
          </T>
        ) : null}
        {r.bankAccount ? (
          <T variant="caption">
            {r.bankAccount.bankName} · {r.bankAccount.accountNumber} · {r.bankAccount.accountName}
          </T>
        ) : null}
      </Section>
      <Section title="Thông tin">
        <InfoRow label="Mã yêu cầu" value={r.code} />
        <InfoRow label="Đơn" value={r.shopOrderCode} />
        <InfoRow label="Shop" value={r.shop.name} />
        <InfoRow label="Thanh toán" value={r.paymentMethod === 'COD' ? 'COD' : 'VNPay'} />
        <InfoRow label="Gửi lúc" value={formatDateTime(r.createdAt)} />
        {r.resolvedAt ? (
          <InfoRow label="Có kết quả lúc" value={formatDateTime(r.resolvedAt)} />
        ) : null}
        {r.refundWithoutReturn ? <InfoRow label="Gửi trả hàng" value="Không cần" /> : null}
        {r.decidedRefund !== null && r.decidedRefund > 0 ? (
          <InfoRow label="Số hoàn" value={formatMoney(r.decidedRefund)} />
        ) : null}
      </Section>
      <Button
        title="Chat với shop"
        variant="secondary"
        icon="chatbubble-ellipses-outline"
        onPress={() =>
          router.push({ pathname: '/chat/shop/[shopId]', params: { shopId: r.shop.id } })
        }
      />
    </>
  );
}

function DisputeSheet({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (statement: string, images: string[]) => Promise<unknown>;
}) {
  const [statement, setStatement] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  return (
    <ConfirmSheet
      visible={visible}
      onClose={() => {
        setStatement('');
        setImages([]);
        onClose();
      }}
      title="Khiếu nại lên quản trị viên"
      description="Trình bày vì sao bạn không đồng ý với shop. Có thể thêm ảnh (ví dụ ảnh mở hộp). Mỗi yêu cầu khiếu nại một lần."
      confirmLabel="Gửi khiếu nại"
      onConfirm={() => {
        if (statement.trim().length < 20) {
          notify('Lời trình bày cần ít nhất 20 ký tự.');
          return Promise.reject(new Error('short'));
        }
        return onSubmit(
          statement.trim(),
          images.map((i) => i.key),
        );
      }}
    >
      <StatementBox
        value={statement}
        onChange={setStatement}
        min={20}
        placeholder="Ví dụ: màn hình bị sọc ngay khi mở hộp, tôi có ảnh lúc mở hộp..."
      />
      <ReturnImagePicker value={images} onChange={setImages} />
    </ConfirmSheet>
  );
}
