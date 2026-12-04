/** Nội dung một yêu cầu trả hàng cho admin (dùng ở Trả hàng và Tranh chấp) */
import { View } from 'react-native';
import { InfoRow, Section, T } from '@/components/ui';
import { EvidenceGallery } from '@/components/private-image';
import { ReturnItemsList, ReturnStatusBadge, ReturnTimeline } from '@/features/account/after-sales';
import { RefundBadge } from '@/features/account/orders';
import { ShipmentPanel } from '@/features/account/shipment';
import type { ReturnRequest } from '@/lib/after-sales-types';
import { formatDateTime, formatMoney } from '@/lib/format';

export function ReturnBody({ ret: r }: { ret: ReturnRequest }) {
  return (
    <>
      <Section title="Yêu cầu" right={<ReturnStatusBadge status={r.status} />}>
        <InfoRow label="Lý do" value={r.reasonLabel || r.reason} />
        <InfoRow label="Gửi lúc" value={formatDateTime(r.createdAt)} />
        {r.deadline ? <InfoRow label="Hạn xử lý" value={formatDateTime(r.deadline)} /> : null}
        {r.resolvedAt ? <InfoRow label="Kết thúc" value={formatDateTime(r.resolvedAt)} /> : null}
        <InfoRow label="Thanh toán" value={r.paymentMethod === 'COD' ? 'COD' : 'VNPay'} />
        <T>{r.description}</T>
        <EvidenceGallery keys={r.images} />
      </Section>
      <Section title="Sản phẩm trả">
        <ReturnItemsList items={r.items} showRestock />
      </Section>
      <Section title="Tiền hoàn" right={<RefundBadge status={r.refundStatus} />}>
        <InfoRow label="Hoàn tối đa" value={formatMoney(r.refundAmount)} />
        {r.decidedRefund !== null ? (
          <InfoRow label="Hoàn theo quyết định" value={formatMoney(r.decidedRefund)} bold />
        ) : null}
        {r.refundWithoutReturn ? <T variant="caption">Hoàn tiền không cần gửi trả hàng.</T> : null}
        {r.platformCovers ? <T variant="caption">Sàn chịu khoản hoàn này.</T> : null}
        {r.bankAccount ? (
          <InfoRow
            label="Tài khoản nhận"
            value={`${r.bankAccount.bankName} · ${r.bankAccount.accountNumber} · ${r.bankAccount.accountName}`}
          />
        ) : null}
      </Section>
      {r.sellerNote || r.sellerImages.length ? (
        <Section title="Phản hồi của shop">
          {r.sellerNote ? <T>{r.sellerNote}</T> : null}
          <EvidenceGallery keys={r.sellerImages} />
        </Section>
      ) : null}
      {r.disputeNote || r.disputeImages.length ? (
        <Section title="Khiếu nại của người mua">
          {r.disputeNote ? <T>{r.disputeNote}</T> : null}
          <EvidenceGallery keys={r.disputeImages} />
        </Section>
      ) : null}
      {r.shipment ? (
        <Section title="Vận đơn trả hàng">
          <ShipmentPanel shipment={r.shipment} forSeller />
        </Section>
      ) : null}
      {r.history?.length ? (
        <Section title="Lịch sử">
          <View>
            <ReturnTimeline history={r.history} />
          </View>
        </Section>
      ) : null}
    </>
  );
}
