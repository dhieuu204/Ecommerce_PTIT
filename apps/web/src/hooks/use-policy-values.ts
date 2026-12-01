import { ratePercent } from '@/lib/affiliate-types';
import { formatMoney } from '@/lib/format';
import type { RichTextValues } from '@/lib/rich-text';
import { useApprovalConfig, useMarketConfig, usePaymentConfig } from './use-public-config';
import { useSite } from './use-site';

/** Giá trị các biến {{…}} trong nội dung admin soạn, lấy từ cấu hình đang dùng */
export function usePolicyValues(): RichTextValues {
  const market = useMarketConfig()?.settings;
  const payment = usePaymentConfig()?.settings;
  const approval = useApprovalConfig()?.settings;
  const { brand } = useSite();
  return {
    ten_san: brand.name,
    ...(payment && {
      phi_san: ratePercent(payment.platform_fee_percent_x100),
      rut_toi_thieu: formatMoney(payment.withdraw_min_amount),
    }),
    ...(approval && { han_kiem_tra_don: `${approval.review_timeout_hours} giờ` }),
    ...(market && {
      han_thanh_toan: `${market.payment_minutes} phút`,
      han_xac_nhan: `${market.confirm_hours} giờ`,
      han_ban_giao: `${market.handover_hours} giờ`,
      han_tra_hang: `${market.complete_days} ngày`,
      han_shop_tra_loi: `${market.return_response_hours} giờ`,
      han_gui_tra: `${market.return_ship_days} ngày`,
      han_kiem_hang: `${market.return_inspect_hours} giờ`,
      han_khieu_nai: `${market.return_dispute_hours} giờ`,
      han_danh_gia: `${market.review_days} ngày`,
    }),
  };
}
