/**
 * Thanh toán trả trước: tạo lần thanh toán (POST /orders/{id}/pay) rồi mở cổng.
 * - Cổng MÔ PHỎNG: payUrl là trang /thanh-toan/mo-phong?ref= của web → mở màn /mock-gateway ngay trong app.
 * - VNPay: mở trang VNPay trong màn /vnpay-gateway (nhúng trong app, không dùng trình duyệt rời). VNPay đưa người
 *   mua về trang kết quả của web; màn đó bắt lại đường dẫn này, không mở trang web mà chuyển tham số sang
 *   /payment-result để báo payment-service bằng phiên đăng nhập của app.
 */
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { API, api, ApiError } from '@/lib/api';
import type { PaymentLink } from '@/lib/order-types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** payment-service có thể chưa kịp nhận đơn (sự kiện qua RabbitMQ) → ORDER_NOT_READY thì thử lại vài lần */
export async function startPayment(orderId: string): Promise<PaymentLink> {
  const key = Crypto.randomUUID();
  for (let i = 0; ; i++) {
    try {
      return await api<PaymentLink>(`${API.market}/orders/${orderId}/pay`, {
        method: 'POST',
        idempotencyKey: key,
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ORDER_NOT_READY' && i < 8) {
        await sleep(800);
        continue;
      }
      throw e;
    }
  }
}

/** Tham số trên đường dẫn: ?a=1&b=2 → { a: '1', b: '2' } (giá trị có dấu = vẫn giữ nguyên) */
export function queryParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const q = url.split('#')[0]!.split('?')[1];
  if (!q) return out;
  for (const part of q.split('&')) {
    const i = part.indexOf('=');
    const k = i < 0 ? part : part.slice(0, i);
    const v = i < 0 ? '' : part.slice(i + 1);
    if (k) out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

/** Trang VNPay đưa người mua về: payment-service đặt vnp_ReturnUrl = WEB_URL + đường dẫn này (vnpay.gateway.ts) */
const VNPAY_RETURN_PATH = '/thanh-toan/ket-qua';

/** Đường dẫn là lúc VNPay đưa người mua về (có vnp_TxnRef): trả các tham số VNPay gửi kèm; không phải thì null */
export function gatewayReturn(url: string): Record<string, string> | null {
  const path = url.split('#')[0]!.split('?')[0]!;
  if (!path.endsWith(VNPAY_RETURN_PATH)) return null;
  const params = queryParams(url);
  return params.vnp_TxnRef ? params : null;
}

/** Mở cổng thanh toán của một lần thanh toán. `replace`: thay màn hiện tại (từ trang đặt hàng) */
export function openPayment(link: PaymentLink, orderId: string, replace = false) {
  const go = replace ? router.replace : router.push;
  if (link.gateway === 'MOCK') {
    const ref = queryParams(link.payUrl).ref ?? '';
    go({ pathname: '/mock-gateway', params: { ref, orderId } });
    return;
  }
  go({ pathname: '/vnpay-gateway', params: { url: link.payUrl, orderId } });
}
