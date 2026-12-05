import {
  AFFILIATE_APPLICATION_SUBMITTED,
  AFFILIATE_DECIDED,
  type AffiliateApplicationSubmittedPayload,
  type AffiliateDecidedPayload,
} from './affiliate';
import type { EventEnvelope } from './envelope';
import {
  ADJUSTMENT_APPROVED,
  ADJUSTMENT_EXECUTED,
  WITHDRAWAL_APPROVAL_DECIDED,
  WITHDRAWAL_CANCELLED,
  WITHDRAWAL_REQUESTED,
  WITHDRAWAL_UPDATED,
  type AdjustmentApprovedPayload,
  type AdjustmentExecutedPayload,
  type WithdrawalApprovalDecidedPayload,
  type WithdrawalCancelledPayload,
  type WithdrawalRequestedPayload,
  type WithdrawalUpdatedPayload,
} from './finance';
import {
  ADMIN_ALERT_CREATED,
  NOTIFICATION_CREATED,
  type AdminAlertCreatedPayload,
  type NotificationCreatedPayload,
} from './notification';
import {
  ORDER_CHECK_DECIDED,
  ORDER_CHECK_HELD,
  ORDER_PLACED,
  SHOP_ORDER_CANCELLED,
  SHOP_ORDER_COMPLETED,
  SHOP_ORDER_DELIVERED,
  SHOP_ORDER_DELIVERY_FAILED,
  SHOP_ORDER_INCIDENT_CONFIRMED,
  type OrderCheckDecidedPayload,
  type OrderCheckHeldPayload,
  type OrderPlacedPayload,
  type ShopOrderCancelledPayload,
  type ShopOrderCompletedPayload,
  type ShopOrderDeliveredPayload,
  type ShopOrderDeliveryFailedPayload,
  type ShopOrderIncidentConfirmedPayload,
} from './order';
import {
  AFFILIATE_COMMISSION_REVERSED,
  EARNINGS_RELEASED,
  PAYMENT_EXPIRED,
  PAYMENT_SUCCEEDED,
  REFUND_UPDATED,
  SELLER_EARNINGS_RECORDED,
  WALLET_ADJUSTED,
  type AffiliateCommissionReversedPayload,
  type EarningsReleasedPayload,
  type WalletAdjustedPayload,
  type PaymentExpiredPayload,
  type PaymentSucceededPayload,
  type RefundUpdatedPayload,
  type SellerEarningsRecordedPayload,
} from './payment';
import {
  DISPUTE_DECIDED,
  DISPUTE_OPENED,
  RETURN_REQUESTED,
  RETURN_RESOLVED,
  type DisputeDecidedPayload,
  type DisputeOpenedPayload,
  type ReturnRequestedPayload,
  type ReturnResolvedPayload,
} from './return';
import {
  SHOP_APPLICATION_DECIDED,
  SHOP_APPLICATION_SUBMITTED,
  SHOP_SUSPENSION_DECIDED,
  PRODUCT_MODERATION_DECIDED,
  REVIEW_MODERATION_DECIDED,
  type ProductModerationDecidedPayload,
  type ReviewModerationDecidedPayload,
  type ShopApplicationDecidedPayload,
  type ShopApplicationSubmittedPayload,
  type ShopSuspensionDecidedPayload,
} from './shop';
import { USER_PROFILE_UPDATED, type UserProfileUpdatedPayload } from './user';

export * from './affiliate';
export * from './envelope';
export * from './finance';
export * from './notification';
export * from './order';
export * from './payment';
export * from './return';
export * from './shop';
export * from './user';

/**
 * Bảng tra tên sự kiện → kiểu payload. Thêm sự kiện mới: khai báo payload ở file theo chủ đề,
 * thêm một dòng vào đây và một mục vào docs/api/events.md.
 */
export interface EventPayloads {
  [SHOP_APPLICATION_SUBMITTED]: ShopApplicationSubmittedPayload;
  [SHOP_APPLICATION_DECIDED]: ShopApplicationDecidedPayload;
  [SHOP_SUSPENSION_DECIDED]: ShopSuspensionDecidedPayload;
  [ORDER_PLACED]: OrderPlacedPayload;
  [SHOP_ORDER_CANCELLED]: ShopOrderCancelledPayload;
  [ORDER_CHECK_DECIDED]: OrderCheckDecidedPayload;
  [PAYMENT_SUCCEEDED]: PaymentSucceededPayload;
  [PAYMENT_EXPIRED]: PaymentExpiredPayload;
  [REFUND_UPDATED]: RefundUpdatedPayload;
  [SHOP_ORDER_DELIVERED]: ShopOrderDeliveredPayload;
  [SHOP_ORDER_COMPLETED]: ShopOrderCompletedPayload;
  [SHOP_ORDER_DELIVERY_FAILED]: ShopOrderDeliveryFailedPayload;
  [SHOP_ORDER_INCIDENT_CONFIRMED]: ShopOrderIncidentConfirmedPayload;
  [SELLER_EARNINGS_RECORDED]: SellerEarningsRecordedPayload;
  [RETURN_REQUESTED]: ReturnRequestedPayload;
  [RETURN_RESOLVED]: ReturnResolvedPayload;
  [DISPUTE_OPENED]: DisputeOpenedPayload;
  [DISPUTE_DECIDED]: DisputeDecidedPayload;
  [WITHDRAWAL_REQUESTED]: WithdrawalRequestedPayload;
  [WITHDRAWAL_CANCELLED]: WithdrawalCancelledPayload;
  [WITHDRAWAL_APPROVAL_DECIDED]: WithdrawalApprovalDecidedPayload;
  [ADJUSTMENT_APPROVED]: AdjustmentApprovedPayload;
  [ADJUSTMENT_EXECUTED]: AdjustmentExecutedPayload;
  [PRODUCT_MODERATION_DECIDED]: ProductModerationDecidedPayload;
  [REVIEW_MODERATION_DECIDED]: ReviewModerationDecidedPayload;
  [WITHDRAWAL_UPDATED]: WithdrawalUpdatedPayload;
  [NOTIFICATION_CREATED]: NotificationCreatedPayload;
  [AFFILIATE_APPLICATION_SUBMITTED]: AffiliateApplicationSubmittedPayload;
  [AFFILIATE_DECIDED]: AffiliateDecidedPayload;
  [USER_PROFILE_UPDATED]: UserProfileUpdatedPayload;
  [ADMIN_ALERT_CREATED]: AdminAlertCreatedPayload;
  [ORDER_CHECK_HELD]: OrderCheckHeldPayload;
  [EARNINGS_RELEASED]: EarningsReleasedPayload;
  [AFFILIATE_COMMISSION_REVERSED]: AffiliateCommissionReversedPayload;
  [WALLET_ADJUSTED]: WalletAdjustedPayload;
}

/** Phiên bản nội dung của sự kiện đã đổi kiểu không tương thích; sự kiện không có ở đây là version 1 */
export const EVENT_VERSIONS: Partial<Record<keyof EventPayloads, number>> = {
  [WITHDRAWAL_REQUESTED]: 2,
  [WITHDRAWAL_UPDATED]: 2,
};

export type EventType = keyof EventPayloads;
export type SanEvent<T extends EventType = EventType> = EventEnvelope<T, EventPayloads[T]>;
