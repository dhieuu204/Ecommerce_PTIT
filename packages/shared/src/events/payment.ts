/** Sự kiện của luồng thanh toán và hoàn tiền (P3: PAY-02, PAY-04, REF-01, ORD-04). */

/** Phí sàn và tiền seller của một đơn con (payment-service sở hữu phí sàn) */
export interface ShopOrderEarning {
  shopOrderId: string;
  /** Phí sàn tính theo phần vạn: 500 = 5,00% */
  platformFeeRate: number;
  platformFee: number;
  /** Seller dự kiến nhận = tiền hàng sau voucher shop - phí sàn */
  sellerAmount: number;
}

/** payment-service → marketplace-service: tiền của đơn tổng đã về và được áp vào đơn. */
export const PAYMENT_SUCCEEDED = 'payment.succeeded';
export interface PaymentSucceededPayload {
  orderId: string;
  paymentId: string;
  amount: number;
  paidAt: string;
  shopOrders: ShopOrderEarning[];
}

/** payment-service → marketplace-service: hết hạn thanh toán / hết số lần thử mà không có tiền. */
export const PAYMENT_EXPIRED = 'payment.expired';
export interface PaymentExpiredPayload {
  orderId: string;
  reason: 'TIMEOUT' | 'ATTEMPTS_EXHAUSTED';
  expiredAt: string;
}

/** Trạng thái khoản hoàn mà marketplace hiển thị cho buyer/seller */
export type RefundDisplayStatus = 'PROCESSING' | 'NEEDS_MANUAL' | 'SUCCEEDED' | 'MANUAL_DONE';

/** payment-service → marketplace-service: khoản hoàn đổi trạng thái. */
export const REFUND_UPDATED = 'refund.updated';
export interface RefundUpdatedPayload {
  refundId: string;
  orderId: string;
  /** null: hoàn cả khoản trả muộn/trả trùng, không gắn đơn con */
  shopOrderId: string | null;
  /** P5: khoản hoàn của một yêu cầu trả hàng. Thiếu (bản cũ) hoặc null: không phải trả hàng */
  returnId?: string | null;
  amount: number;
  status: RefundDisplayStatus;
  /** marketplace chỉ áp trạng thái mới hơn */
  updatedAt: string;
}

/**
 * payment-service → marketplace-service: đã ghi tiền seller của các đơn con khi nhận đơn (P4). Đơn COD không
 * có bước "thanh toán thành công" nên marketplace lấy phí sàn và số seller dự kiến nhận từ sự kiện này.
 */
export const SELLER_EARNINGS_RECORDED = 'seller_earnings.recorded';
export interface SellerEarningsRecordedPayload {
  orderId: string;
  shopOrders: ShopOrderEarning[];
}

/**
 * payment-service → marketplace-service (tài liệu 26): tiền một đơn con chuyển từ "đang giữ" sang số dư khả dụng
 * của shop (và hoa hồng của cộng tác viên, nếu đơn qua link). marketplace báo chủ shop và cộng tác viên.
 */
export const EARNINGS_RELEASED = 'earnings.released';
export interface EarningsReleasedPayload {
  shopOrderId: string;
  shopOrderCode: string;
  shopId: string;
  /** Số tiền vào số dư khả dụng của shop (đồng) */
  sellerAmount: number;
  /** null khi đơn không qua cộng tác viên hoặc hoa hồng bằng 0 */
  affiliate: { affiliateId: string; commission: number } | null;
  releasedAt: string;
}

/** payment-service → marketplace-service (tài liệu 26): hoa hồng của cộng tác viên bị hủy hoặc giảm. */
export const AFFILIATE_COMMISSION_REVERSED = 'affiliate_commission.reversed';
export interface AffiliateCommissionReversedPayload {
  shopOrderId: string;
  shopOrderCode: string;
  affiliateId: string;
  /** Số hoa hồng bị trừ (đồng, số dương) */
  amount: number;
  /** CANCELLED: đơn hủy; RETURNED: trả hàng */
  reason: 'CANCELLED' | 'RETURNED';
  at: string;
}

/** payment-service → marketplace-service (tài liệu 26): một điều chỉnh ví đã thực thi trên một ví. */
export const WALLET_ADJUSTED = 'wallet.adjusted';
export interface WalletAdjustedPayload {
  adjustmentId: string;
  /** Chủ ví: shop hoặc cộng tác viên */
  owner: { type: 'SHOP'; shopId: string } | { type: 'AFFILIATE'; affiliateId: string };
  /** Đồng; dương là cộng, âm là trừ */
  amount: number;
  reason: string;
  at: string;
}
