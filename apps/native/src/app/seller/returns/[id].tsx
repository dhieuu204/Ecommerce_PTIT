import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  Badge,
  Button,
  Divider,
  ErrorState,
  Field,
  InfoRow,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
  MoneyRow,
} from '@/components/ui';
import { CANCEL_ACTOR } from '@/lib/order-labels';
import { EvidenceGallery } from '@/components/private-image';
import {
  ActionBanner,
  CheckRow,
  ConfirmSheet,
  EvidencePicker,
  type PickedImage,
  ProductThumb,
  RadioRow,
} from '@/features/seller/ui';
import {
  ghnStatusLabel,
  RefundBadge,
  RETURN_STATUS,
  ReturnStatusBadge,
  SHIPMENT_STATUS,
} from '@/features/seller/labels';
import { SELLER_ORDERS_KEY, SELLER_RETURNS_KEY } from '@/features/seller/queries';
import type { ReturnRequest } from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { errorMessage } from '@/lib/query';
import { colors, radius } from '@/theme';

type Dialog = null | 'ACCEPT' | 'REJECT' | 'INSPECT';

/**
 * Kênh người bán › Chi tiết trả hàng (RET-02, RET-03): chấp nhận (gửi hàng về hoặc hoàn tiền ngay), từ chối
 * có lý do, kiểm hàng trả (chọn dòng nhập lại kho; hàng không đúng thì khiếu nại).
 */
export default function SellerReturnDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const key = [...SELLER_RETURNS_KEY, 'detail', id];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<ReturnRequest>(`${API.market}/shops/me/returns/${id}`),
    refetchInterval: (q) => (q.state.data?.shipment?.status === 'CREATING' ? 5000 : false),
  });
  const [dialog, setDialog] = useState<Dialog>(null);

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) =>
      api<ReturnRequest>(`${API.market}/shops/me/returns/${id}/${path}`, { method: 'POST', body }),
    onSuccess: (r, { path }) => {
      queryClient.setQueryData(key, r);
      void queryClient.invalidateQueries({ queryKey: [...SELLER_RETURNS_KEY, 'list'] });
      void queryClient.invalidateQueries({ queryKey: SELLER_ORDERS_KEY });
      notify(
        path === 'accept'
          ? r.status === 'REFUNDING'
            ? 'Đã chấp nhận, sàn hoàn tiền cho người mua.'
            : 'Đã chấp nhận, GHN sẽ lấy hàng trả ở nhà người mua.'
          : path === 'reject'
            ? 'Đã từ chối yêu cầu.'
            : r.status === 'DISPUTED'
              ? 'Đã gửi khiếu nại, quản trị viên sẽ phân xử.'
              : 'Đã xác nhận hàng trả, sàn hoàn tiền cho người mua.',
      );
    },
    onError: (e) => {
      notify(errorMessage(e));
      void detail.refetch();
    },
  });

  if (detail.isPending || detail.isError) {
    return (
      <>
        <Stack.Screen options={{ title: 'Yêu cầu trả hàng' }} />
        {detail.isPending ? (
          <Loading />
        ) : (
          <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
        )}
      </>
    );
  }
  const r = detail.data;
  const busy = action.isPending;
  const run = (path: string, body: object) => action.mutateAsync({ path, body });
  const decided = r.decidedRefund !== null;

  return (
    <Screen onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: `Yêu cầu ${r.code}` }} />
      <View style={{ gap: 12 }}>
        <Row between wrap gap={6}>
          <T variant="caption" style={{ flex: 1 }}>
            Đơn {r.shopOrderCode} · người mua {r.buyer?.name ?? ''} · gửi{' '}
            {formatDateTime(r.createdAt)}
          </T>
          <ReturnStatusBadge status={r.status} />
        </Row>

        <SellerStatus
          ret={r}
          busy={busy}
          onAccept={() => setDialog('ACCEPT')}
          onReject={() => setDialog('REJECT')}
          onInspect={() => setDialog('INSPECT')}
        />

        <Section title={`Món trả (${r.items.reduce((a, i) => a + i.quantity, 0)})`}>
          {r.items.map((it, i) => (
            <View key={it.orderItemId}>
              {i > 0 ? <Divider /> : null}
              <Row gap={10} style={{ paddingVertical: 8 }}>
                <ProductThumb url={it.image} size={52} />
                <View style={{ flex: 1 }}>
                  <T numberOfLines={2}>{it.productName}</T>
                  <T variant="caption">
                    {it.variantName ? `${it.variantName} · ` : ''}Trả {it.quantity}/
                    {it.purchasedQuantity}
                  </T>
                  <Row between>
                    <T variant="caption">{it.restocked ? 'Đã nhập lại kho' : ''}</T>
                    <T>{formatMoney(it.refundAmount)}</T>
                  </Row>
                </View>
              </Row>
            </View>
          ))}
        </Section>

        <Section title="Lý do và bằng chứng của người mua">
          <T bold>{r.reasonLabel || r.reason}</T>
          <T muted>{r.description}</T>
          <EvidenceGallery keys={r.images} />
          {r.disputeNote ? (
            <View style={{ gap: 6, marginTop: 6 }}>
              <Divider />
              <T bold>Lời khiếu nại</T>
              <T muted>{r.disputeNote}</T>
              <EvidenceGallery keys={r.disputeImages} />
            </View>
          ) : null}
        </Section>

        {r.sellerNote || r.sellerImages.length > 0 ? (
          <Section
            title={
              r.disputeStage === 'GOODS_PROBLEM'
                ? 'Shop báo hàng trả về không đúng'
                : 'Lời của shop'
            }
          >
            {r.sellerNote ? <T muted>{r.sellerNote}</T> : null}
            <EvidenceGallery keys={r.sellerImages} />
          </Section>
        ) : null}

        {r.shipment ? (
          <Section title="Vận đơn trả hàng (người mua → shop)">
            <Row between wrap gap={6}>
              <T>
                Mã vận đơn: <T bold>{r.shipment.ghnCode ?? '—'}</T>
              </T>
              <Badge
                label={SHIPMENT_STATUS[r.shipment.status].label}
                tone={SHIPMENT_STATUS[r.shipment.status].tone}
              />
            </Row>
            {r.shipment.simulated ? (
              <T variant="caption" color={colors.warning}>
                Vận đơn mô phỏng (chưa nối GHN thật).
              </T>
            ) : null}
            {r.shipment.lastError ? (
              <T variant="caption" color={colors.danger}>
                {r.shipment.lastError}
              </T>
            ) : null}
            {r.shipment.tracking?.map((t, i) => (
              <View key={`${t.happenedAt}-${i}`}>
                <T bold={i === 0}>{ghnStatusLabel(t.ghnStatus)}</T>
                {t.note ? <T variant="caption">{t.note}</T> : null}
                <T variant="caption">{formatDateTime(t.happenedAt)}</T>
              </View>
            ))}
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
                strong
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
            <View
              style={{ backgroundColor: colors.warningSoft, padding: 8, borderRadius: radius.md }}
            >
              <T variant="caption">
                Kiện trả bị thất lạc: sàn chịu khoản hoàn, shop không bị trừ tiền.
              </T>
            </View>
          ) : null}
          {r.bankAccount ? (
            <View style={{ backgroundColor: colors.bg, padding: 8, borderRadius: radius.md }}>
              <T variant="caption" bold>
                Tài khoản nhận tiền hoàn
              </T>
              <T variant="caption">
                {r.bankAccount.bankName} · {r.bankAccount.accountNumber} ·{' '}
                {r.bankAccount.accountName}
              </T>
            </View>
          ) : null}
        </Section>

        <Section title="Thông tin">
          <InfoRow label="Mã yêu cầu" value={r.code} />
          <InfoRow label="Đơn" value={r.shopOrderCode} />
          {r.buyer ? <InfoRow label="Người mua" value={r.buyer.name} /> : null}
          <InfoRow label="Thanh toán" value={r.paymentMethod === 'COD' ? 'COD' : 'VNPay'} />
          <InfoRow label="Gửi lúc" value={formatDateTime(r.createdAt)} />
          {r.resolvedAt ? (
            <InfoRow label="Có kết quả lúc" value={formatDateTime(r.resolvedAt)} />
          ) : null}
          {r.refundWithoutReturn ? <InfoRow label="Gửi trả hàng" value="Không cần" /> : null}
          {r.decidedRefund !== null && r.decidedRefund > 0 ? (
            <InfoRow label="Số hoàn" value={formatMoney(r.decidedRefund)} />
          ) : null}
          <Button
            small
            variant="outline"
            title="Xem đơn hàng"
            icon="receipt-outline"
            onPress={() => router.push(`/seller/orders/${r.shopOrderId}`)}
          />
        </Section>

        {r.history?.length ? (
          <Section title="Các bước đã qua">
            {r.history.map((h, i) => (
              <View key={`${h.at}-${i}`}>
                <T bold>{RETURN_STATUS[h.status].label}</T>
                <T variant="caption">
                  {formatDateTime(h.at)} · {h.actorName ?? CANCEL_ACTOR[h.actorType]}
                </T>
                {h.note ? <T variant="caption">{h.note}</T> : null}
              </View>
            ))}
          </Section>
        ) : null}
      </View>

      <AcceptSheet
        visible={dialog === 'ACCEPT'}
        onClose={() => setDialog(null)}
        ret={r}
        onSubmit={(refundWithoutReturn) => run('accept', { refundWithoutReturn })}
      />
      <RejectSheet
        visible={dialog === 'REJECT'}
        onClose={() => setDialog(null)}
        onSubmit={(reason, images) => run('reject', { reason, images })}
      />
      <InspectSheet
        visible={dialog === 'INSPECT'}
        onClose={() => setDialog(null)}
        ret={r}
        onSubmit={(body) => run('inspect', body)}
      />
    </Screen>
  );
}

function SellerStatus({
  ret: r,
  busy,
  onAccept,
  onReject,
  onInspect,
}: {
  ret: ReturnRequest;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
  onInspect: () => void;
}) {
  switch (r.status) {
    case 'REQUESTED':
      return (
        <ActionBanner
          tone="info"
          icon="time-outline"
          title="Người mua yêu cầu trả hàng, chờ bạn trả lời"
          text={`Trả lời trước ${formatDateTime(r.deadline)}; quá hạn yêu cầu được tự chấp nhận. Người mua có thể khiếu nại nếu bạn từ chối.`}
          actions={
            r.actions.canRespond ? (
              <>
                <Button flex variant="outline" title="Từ chối" disabled={busy} onPress={onReject} />
                <Button flex title="Chấp nhận" disabled={busy} onPress={onAccept} />
              </>
            ) : undefined
          }
        />
      );
    case 'REJECTED':
      return (
        <ActionBanner
          tone="muted"
          icon="close-circle-outline"
          title="Bạn đã từ chối yêu cầu"
          text={`Người mua còn khiếu nại được tới ${formatDateTime(r.deadline)}.`}
        />
      );
    case 'DISPUTED':
      return (
        <ActionBanner
          tone="warn"
          icon="scale-outline"
          title="Đang khiếu nại, chờ quản trị viên phân xử"
          text="Tiền của đơn này được giữ tới khi có kết quả."
        />
      );
    case 'SHIPPING_BACK':
      return (
        <ActionBanner
          tone="info"
          icon="car-outline"
          title={
            r.shipment?.status === 'PICKED'
              ? 'GHN đang chuyển hàng trả về shop'
              : 'Chờ GHN lấy hàng ở nhà người mua'
          }
          text="Khi hàng về tới shop, bạn kiểm hàng rồi xác nhận."
        />
      );
    case 'RECEIVED':
      return (
        <ActionBanner
          tone="warn"
          icon="cube-outline"
          title="Hàng trả đã về shop, mời bạn kiểm hàng"
          text={`Kiểm xong trước ${formatDateTime(r.deadline)}; quá hạn sàn tự hoàn tiền cho người mua và hàng không được nhập lại kho.`}
          actions={
            r.actions.canInspect ? (
              <Button
                flex
                icon="cube-outline"
                title="Kiểm hàng"
                disabled={busy}
                onPress={onInspect}
              />
            ) : undefined
          }
        />
      );
    case 'REFUNDING':
    case 'REFUNDED':
      return (
        <ActionBanner
          tone="success"
          icon="checkmark-circle-outline"
          title={`Người mua được hoàn ${formatMoney(r.decidedRefund ?? 0)}`}
          text={
            r.platformCovers
              ? 'Kiện trả bị thất lạc: sàn chịu khoản hoàn, tiền của shop không bị trừ.'
              : 'Tiền của đơn trong ví shop được trừ tương ứng (phí sàn tính lại trên phần còn lại).'
          }
        />
      );
    case 'CLOSED':
      return (
        <ActionBanner
          tone="muted"
          icon="checkmark-circle-outline"
          title="Yêu cầu đã đóng, không hoàn tiền"
        />
      );
    default:
      return <ActionBanner tone="muted" icon="warning-outline" title="Người mua đã hủy yêu cầu" />;
  }
}

/** Đặt lại trạng thái form mỗi lần hộp mở (không dùng effect) */
function useOnOpen(visible: boolean, reset: () => void) {
  const [last, setLast] = useState(false);
  if (visible !== last) {
    setLast(visible);
    if (visible) reset();
  }
}

function AcceptSheet({
  visible,
  onClose,
  ret,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  ret: ReturnRequest;
  onSubmit: (refundWithoutReturn: boolean) => Promise<unknown>;
}) {
  const [noReturn, setNoReturn] = useState(false);
  useOnOpen(visible, () => setNoReturn(ret.reason === 'MISSING'));
  return (
    <ConfirmSheet
      visible={visible}
      onClose={onClose}
      title="Chấp nhận yêu cầu trả hàng"
      description={`Người mua được hoàn tối đa ${formatMoney(ret.refundAmount)}.`}
      confirmLabel="Chấp nhận"
      onConfirm={() => onSubmit(noReturn)}
    >
      <RadioRow
        selected={!noReturn}
        onPress={() => setNoReturn(false)}
        title="Nhận lại hàng rồi hoàn tiền"
        text="Sàn tạo vận đơn GHN lấy hàng ở nhà người mua (sàn trả phí). Bạn kiểm hàng khi nhận được."
      />
      <RadioRow
        selected={noReturn}
        onPress={() => setNoReturn(true)}
        title="Hoàn tiền ngay, không cần gửi trả"
        text="Phù hợp khi thiếu hàng hoặc hàng giá trị thấp. Sàn hoàn tiền ngay cho người mua."
      />
    </ConfirmSheet>
  );
}

function RejectSheet({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: string, images: string[]) => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  useOnOpen(visible, () => {
    setReason('');
    setImages([]);
  });
  return (
    <ConfirmSheet
      visible={visible}
      onClose={onClose}
      title="Từ chối yêu cầu trả hàng"
      description="Ghi rõ lý do (người mua và quản trị viên sẽ đọc nếu có khiếu nại). Có thể thêm ảnh chứng minh."
      confirmLabel="Từ chối"
      danger
      onConfirm={() => {
        if (reason.trim().length < 10) {
          notify('Lý do cần ít nhất 10 ký tự.');
          return Promise.reject(new Error('invalid'));
        }
        return onSubmit(
          reason.trim(),
          images.map((i) => i.key),
        );
      }}
    >
      <Field
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={2000}
        placeholder="Ví dụ: ảnh không cho thấy lỗi, hàng đã được kiểm trước khi gửi..."
        hint={`${reason.trim().length} ký tự (ít nhất 10)`}
      />
      <EvidencePicker value={images} onChange={setImages} />
    </ConfirmSheet>
  );
}

function InspectSheet({
  visible,
  onClose,
  ret,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  ret: ReturnRequest;
  onSubmit: (body: {
    result: 'OK' | 'PROBLEM';
    restockItemIds: string[];
    note?: string;
    images?: string[];
  }) => Promise<unknown>;
}) {
  const [result, setResult] = useState<'OK' | 'PROBLEM'>('OK');
  const [restock, setRestock] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  useOnOpen(visible, () => {
    setResult('OK');
    setRestock(ret.items.map((i) => i.orderItemId));
    setNote('');
    setImages([]);
  });
  const problem = result === 'PROBLEM';
  return (
    <ConfirmSheet
      visible={visible}
      onClose={onClose}
      title="Kiểm hàng trả"
      description="Chọn kết quả kiểm hàng và các dòng còn bán được để nhập lại kho (độc lập với hoàn tiền)."
      confirmLabel={problem ? 'Gửi khiếu nại' : 'Hàng đúng, hoàn tiền'}
      onConfirm={() => {
        if (problem && (note.trim().length < 10 || images.length === 0)) {
          notify('Mô tả ít nhất 10 ký tự và kèm ít nhất 1 ảnh.');
          return Promise.reject(new Error('invalid'));
        }
        return onSubmit({
          result,
          restockItemIds: restock,
          ...(problem ? { note: note.trim(), images: images.map((i) => i.key) } : {}),
        });
      }}
    >
      <Row gap={8}>
        <View style={{ flex: 1 }}>
          <RadioRow
            selected={!problem}
            onPress={() => setResult('OK')}
            title="Hàng đúng như yêu cầu"
          />
        </View>
        <View style={{ flex: 1 }}>
          <RadioRow
            selected={problem}
            onPress={() => setResult('PROBLEM')}
            title="Hàng trả về không đúng"
          />
        </View>
      </Row>
      {ret.items.map((it) => (
        <CheckRow
          key={it.orderItemId}
          checked={restock.includes(it.orderItemId)}
          onToggle={() =>
            setRestock((p) =>
              p.includes(it.orderItemId)
                ? p.filter((x) => x !== it.orderItemId)
                : [...p, it.orderItemId],
            )
          }
          image={it.image}
          title={it.productName}
          subtitle={`${it.variantName ? `${it.variantName} · ` : ''}nhập lại ${it.quantity}`}
        />
      ))}
      {problem ? (
        <>
          <Field
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={2000}
            placeholder="Ví dụ: hàng gửi về không phải hàng shop đã bán, đã qua sử dụng, thiếu phụ kiện..."
            hint={`${note.trim().length} ký tự (ít nhất 10)`}
          />
          <EvidencePicker value={images} onChange={setImages} />
          <T variant="caption">
            Quản trị viên sẽ phân xử: hoàn toàn bộ, hoàn một phần hoặc không hoàn.
          </T>
        </>
      ) : null}
    </ConfirmSheet>
  );
}
