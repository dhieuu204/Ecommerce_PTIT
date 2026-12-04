/** Cấu hình công khai của 4 service (GET /public-config), giống apps/web/src/hooks/use-public-config.ts */
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { API, api } from '@/lib/api';
import { REVIEW_LIMITS } from '@/lib/engagement-types';
import { LIMITS } from '@/lib/limits';
import { PRODUCT_LIMITS } from '@/lib/product-limits';

/** Đang nối hệ thống thật, môi trường thử của đối tác, hay phần mô phỏng của sàn */
export interface PartnerMode {
  simulated: boolean;
  sandbox: boolean;
}

interface MarketConfig {
  settings: {
    payment_minutes: number;
    confirm_hours: number;
    handover_hours: number;
    complete_days: number;
    return_response_hours: number;
    return_ship_days: number;
    return_inspect_hours: number;
    return_dispute_hours: number;
    review_days: number;
  };
  limits: {
    shopLogoMaxMb: number;
    shopCoverMaxMb: number;
    bannerMaxMb: number;
    productMaxImages: number;
    productImageMaxMb: number;
    variantMaxOptions: number;
    priceMin: number;
    priceMax: number;
    weightMaxGrams: number;
    stockMax: number;
    voucherMaxDays: number;
    reviewMaxImages: number;
    reviewImageMaxMb: number;
    returnMaxImages: number;
    returnImageMaxMb: number;
    chatImageMaxMb: number;
    reportMaxImages: number;
    reportImageMaxMb: number;
  };
  shipping: PartnerMode;
}

interface PaymentConfig {
  settings: { platform_fee_percent_x100: number; withdraw_min_amount: number };
  limits: { receiptMaxMb: number; codFileMaxMb: number };
  payment: PartnerMode;
}

interface ApprovalConfig {
  settings: { review_timeout_hours: number; dispute_sla_hours: number };
}

interface UserConfig {
  limits: {
    codeTtlMinutes: number;
    codeMaxAttempts: number;
    resendCooldownSeconds: number;
    maxAddresses: number;
  };
}

/**
 * Con số chính sách (admin sửa ở Cấu hình chính sách) và giới hạn nhập liệu của từng service. Chưa tải xong thì
 * `data` trống: giao diện bỏ phần ghi số, không hiện số đoán.
 */
function useConfig<T>(service: keyof typeof API) {
  return useQuery({
    queryKey: ['public-config', service],
    queryFn: () => api<T>(`${API[service]}/public-config`),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export const useMarketConfig = () => useConfig<MarketConfig>('market').data;
export const usePaymentConfig = () => useConfig<PaymentConfig>('payment').data;
export const useApprovalConfig = () => useConfig<ApprovalConfig>('approval').data;

/**
 * Tải giới hạn nhập liệu lúc mở app và thay các giá trị mặc định mà form đang dùng (LIMITS, PRODUCT_LIMITS,
 * REVIEW_LIMITS). Gắn một lần ở app/_layout.tsx, bên trong QueryClientProvider.
 */
export function PublicConfigLoader() {
  const market = useMarketConfig();
  const payment = usePaymentConfig();
  const user = useConfig<UserConfig>('user').data;

  useEffect(() => {
    if (market) {
      const l = market.limits;
      Object.assign(LIMITS, l);
      Object.assign(PRODUCT_LIMITS, {
        maxImages: l.productMaxImages,
        imageMaxMb: l.productImageMaxMb,
        maxOptions: l.variantMaxOptions,
        priceMin: l.priceMin,
        priceMax: l.priceMax,
        weightMax: l.weightMaxGrams,
        stockMax: l.stockMax,
        voucherMaxDays: l.voucherMaxDays,
      });
      Object.assign(REVIEW_LIMITS, {
        maxImages: l.reviewMaxImages,
        imageMaxMb: l.reviewImageMaxMb,
      });
    }
    if (payment) Object.assign(LIMITS, payment.limits);
    if (user) Object.assign(LIMITS, user.limits);
  }, [market, payment, user]);

  return null;
}
