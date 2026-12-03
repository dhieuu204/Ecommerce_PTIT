/** Nhãn của màn Duyệt đơn (RSK-01, P7 chống gian lận), giống apps/web/src/pages/admin/order-checks.tsx */
import type { Tone } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import type { OrderCheck, OrderCheckRuleHit, OrderCheckStatus, ScoredRule } from '@/lib/order-types';

export const CHECK_STATUS: Record<OrderCheckStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  PASSED: { label: 'Đã qua', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
  TIMEOUT: { label: 'Quá hạn, đã hủy', tone: 'danger' },
  CANCELLED: { label: 'Đơn đã hủy', tone: 'neutral' },
};

export const REJECT_REASONS = [
  'Thông tin người nhận bất thường',
  'Nghi ngờ gian lận thanh toán',
  'Số lượng mua bất thường',
  'Nghi nhiều tài khoản của cùng một người (dùng lại voucher)',
  'Nghi người bán tự mua hàng của shop mình',
  'Từng nhiều lần không nhận hàng COD',
];

/** Tên ngắn của luật điểm (P7) */
export const SCORED_LABEL: Record<ScoredRule, string> = {
  SELF_DEALING: 'Người bán tự mua',
  COD_FAIL_HISTORY: 'Từng bom hàng COD',
  VOUCHER_REUSE: 'Dùng lại voucher sàn',
  LINKED_ACCOUNTS: 'Nhiều tài khoản liên kết',
  VELOCITY: 'Đặt dồn dập',
  NEW_BUYER: 'Người mua mới, đơn lớn',
  HIGH_RETURN: 'Trả hàng nhiều',
  BULK_QTY: 'Mua số lượng lớn',
};

export const VIA_LABEL = { PHONE: 'số điện thoại', ADDRESS: 'địa chỉ', DEVICE: 'thiết bị' } as const;

export const isScored = (r: OrderCheckRuleHit): r is Extract<OrderCheckRuleHit, { points: number }> =>
  'points' in r;

export const ruleText = (r: OrderCheckRuleHit) =>
  isScored(r)
    ? `${SCORED_LABEL[r.rule]} (+${r.points})`
    : r.rule === 'TOTAL'
      ? `Đơn từ ${formatMoney(r.threshold)}`
      : `Đơn COD từ ${formatMoney(r.threshold)}`;

/** Nhãn điểm rủi ro: không hiện khi 0 điểm, đỏ khi rủi ro cao */
export function riskLabel(c: OrderCheck): { label: string; tone: Tone } | null {
  if (c.riskScore === 0) return null;
  const high = c.riskLevel === 'HIGH';
  return { label: `${high ? 'Rủi ro cao' : 'Rủi ro'} · ${c.riskScore} điểm`, tone: high ? 'danger' : 'warning' };
}
