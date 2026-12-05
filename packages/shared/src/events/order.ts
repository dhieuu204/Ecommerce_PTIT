/** Sự kiện của luồng đặt hàng và kiểm tra đơn (P3: ORD-01, ORD-05, RSK-01). */

/** Trả trước qua VNPay, hoặc thanh toán khi nhận hàng (COD, từ P4) */
export type PaymentMethod = 'VNPAY' | 'COD';

/** Ai hủy đơn con */
export type CancelActor = 'BUYER' | 'SELLER' | 'ADMIN' | 'SYSTEM';

/** Một dòng hàng chép vào sự kiện (để admin duyệt đơn xem được mà không gọi ngược marketplace) */
export interface PlacedOrderItem {
  name: string;
  /** Ví dụ "Đen, 128GB"; '' nếu không có phân loại */
  variant: string;
  price: number;
  quantity: number;
}

export interface PlacedShopOrder {
  shopOrderId: string;
  /** Mã đơn con, ví dụ 261011ABC123-1 */
  code: string;
  shopId: string;
  shopName: string;
  /** Chủ shop: approval-service chặn admin tự duyệt đơn của shop mình */
  ownerId: string;
  /** Tiền hàng */
  subtotal: number;
  shopDiscount: number;
  /** Phần voucher sàn chia cho đơn con này */
  platformDiscount: number;
  shippingFee: number;
  /**
   * Phần mã miễn phí vận chuyển của đơn con (VCH-04, sàn chịu). Sự kiện cũ (trước VCH-04) không có trường
   * này: coi là 0
   */
  shippingDiscount?: number;
  /** Phần phí ship shop chịu (SHP-10), trừ vào tiền shop nhận. Sự kiện cũ không có: coi là 0 */
  shopShippingDiscount?: number;
  /** Buyer trả = subtotal - shopDiscount - platformDiscount + shippingFee - shopShippingDiscount - shippingDiscount */
  total: number;
  items: PlacedOrderItem[];
  /**
   * Cộng tác viên của đơn con (P7, AFF-04); null hoặc thiếu = không có. `commission` = tổng hoa hồng
   * các dòng, shop trả, trừ vào tiền seller nhận
   */
  affiliate?: PlacedAffiliate | null;
}

/** CTV gắn với đơn con lúc đặt (P7) */
export interface PlacedAffiliate {
  affiliateId: string;
  /** Tài khoản của CTV (chủ ví CTV bên payment-service) */
  userId: string;
  /** Tên hiển thị của CTV */
  name: string;
  commission: number;
}

/** marketplace-service → payment-service, approval-service: buyer đặt hàng thành công. */
export const ORDER_PLACED = 'order.placed';
export interface OrderPlacedPayload {
  orderId: string;
  /** Mã đơn tổng, ví dụ 261011ABC123 */
  code: string;
  buyer: { userId: string; name: string; email: string };
  paymentMethod: PaymentMethod;
  /** Tổng buyer phải trả (đồng) = tổng total các đơn con */
  total: number;
  /** Hạn thanh toán; null với đơn COD */
  payBefore: string | null;
  /** Tên tỉnh/thành nhận hàng */
  shippingProvince: string;
  shopOrders: PlacedShopOrder[];
  placedAt: string;
  /**
   * Lịch sử mua của người mua trước đơn này (tài liệu 27), chỉ có với đơn COD: approval-service xét rủi ro.
   * Không có (đơn trả trước, hoặc tin cũ) thì coi như không có dấu hiệu rủi ro.
   */
  buyerHistory?: BuyerHistory;
}

/** Lịch sử mua để xét rủi ro đơn COD (tài liệu 27). marketplace tính, không gồm đơn đang đặt. */
export interface BuyerHistory {
  /** Số đơn tổng có ít nhất một đơn con đã giao thành công (DELIVERED, COMPLETED) */
  deliveredOrders: number;
  /** Lúc các đơn COD giao thất bại (bỏ đơn, từ chối nhận) trong 365 ngày, mới nhất trước, tối đa 20 */
  failedCodAt: string[];
  /** Số đơn COD khác đang mở (chưa giao xong, chưa hủy) */
  openCodOrders: number;
}

/** marketplace-service → payment-service, approval-service: một đơn con bị hủy. */
export const SHOP_ORDER_CANCELLED = 'shop_order.cancelled';
export interface ShopOrderCancelledPayload {
  orderId: string;
  shopOrderId: string;
  code: string;
  shopId: string;
  cancelledBy: CancelActor;
  reason: string;
  /** true khi sau lần hủy này mọi đơn con của đơn tổng đều đã hủy */
  orderCancelled: boolean;
  cancelledAt: string;
}

/** approval-service → marketplace-service: kết quả kiểm tra đơn. */
export const ORDER_CHECK_DECIDED = 'order_check.decided';
export interface OrderCheckDecidedPayload {
  orderId: string;
  checkId: string;
  /** PASSED: qua (tự động hoặc admin duyệt); REJECTED: admin từ chối; TIMEOUT: quá hạn chưa duyệt */
  result: 'PASSED' | 'REJECTED' | 'TIMEOUT';
  /** Bắt buộc khi REJECTED/TIMEOUT */
  reason: string | null;
  /** null khi tự động (không chạm luật, quá hạn) */
  decidedBy: { userId: string; name: string } | null;
  decidedAt: string;
}

/** approval-service → marketplace-service (tài liệu 26): đơn chạm luật, giữ lại chờ admin duyệt trước hạn. */
export const ORDER_CHECK_HELD = 'order_check.held';
export interface OrderCheckHeldPayload {
  orderId: string;
  checkId: string;
  /** Quá hạn này chưa duyệt thì đơn bị hủy (TIMEOUT) */
  deadline: string;
}

// ----- P4: giao hàng -----

/** marketplace-service → payment-service: GHN giao thành công một đơn con. */
export const SHOP_ORDER_DELIVERED = 'shop_order.delivered';
export interface ShopOrderDeliveredPayload {
  orderId: string;
  shopOrderId: string;
  paymentMethod: PaymentMethod;
  /** Mã vận đơn GHN (khớp file đối soát COD) */
  ghnCode: string;
  /** Số GHN thu hộ; 0 với trả trước */
  codAmount: number;
  /** Phí GHN tính cho vận đơn; null nếu chưa biết */
  carrierFee: number | null;
  deliveredAt: string;
}

/** marketplace-service → payment-service: đơn con hoàn tất. */
export const SHOP_ORDER_COMPLETED = 'shop_order.completed';
export interface ShopOrderCompletedPayload {
  orderId: string;
  shopOrderId: string;
  /** BUYER: người mua bấm "Đã nhận"; SYSTEM: hết hạn, hoặc yêu cầu trả hàng đã kết thúc */
  completedBy: 'BUYER' | 'SYSTEM';
  /**
   * P5: yêu cầu trả hàng của đơn con (nếu có). payment-service chưa nhận return.resolved của yêu cầu này
   * thì chưa chuyển tiền sang khả dụng. Thiếu (bản cũ) = null.
   */
  returnId?: string | null;
  completedAt: string;
}

/** marketplace-service → payment-service: giao thất bại lần cuối, bắt đầu hoàn kiện. */
export const SHOP_ORDER_DELIVERY_FAILED = 'shop_order.delivery_failed';
export interface ShopOrderDeliveryFailedPayload {
  orderId: string;
  shopOrderId: string;
  paymentMethod: PaymentMethod;
  /** Trả trước: tiền hàng sau voucher (không hoàn phí ship chiều đi); COD: 0 */
  refundAmount: number;
  failedAt: string;
}

/** marketplace-service → payment-service: admin xác nhận GHN làm mất/hỏng hàng. */
export const SHOP_ORDER_INCIDENT_CONFIRMED = 'shop_order.incident_confirmed';
export interface ShopOrderIncidentConfirmedPayload {
  orderId: string;
  shopOrderId: string;
  paymentMethod: PaymentMethod;
  /** Trả trước: hoàn đủ số đã trả cho đơn con; COD: 0 */
  refundAmount: number;
  note: string;
  confirmedAt: string;
}
