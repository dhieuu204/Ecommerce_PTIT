/**
 * Thanh toán trả trước: tạo lần thanh toán (POST /orders/{id}/pay) rồi mở cổng.
 * - Cổng MÔ PHỎNG: payUrl là trang /thanh-toan/mo-phong?ref= của web → mở màn /mock-gateway ngay trong app.
 * - VNPay: mở trình duyệt trong app; VNPay đưa người mua về trang kết quả của web (WEB_URL), trang đó tự báo
 *   kết quả cho payment-service. Đóng trình duyệt xong thì sang /payment-result để hỏi trạng thái.
 */
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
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

/** Tham số trên đường dẫn: ?a=1&b=2 → { a: '1', b: '2' } */
export function queryParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const q = url.split('?')[1]?.split('#')[0];
  if (!q) return out;
  for (const part of q.split('&')) {
    const [k, v = ''] = part.split('=');
    if (k) out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

/** Mở cổng thanh toán của một lần thanh toán. `replace`: thay màn hiện tại (từ trang đặt hàng) */
export async function openPayment(link: PaymentLink, orderId: string, replace = false) {
  const go = replace ? router.replace : router.push;
  if (link.gateway === 'MOCK') {
    const ref = queryParams(link.payUrl).ref ?? '';
    go({ pathname: '/mock-gateway', params: { ref, orderId } });
    return;
  }
  go({ pathname: '/payment-result', params: { orderId } });
  await WebBrowser.openBrowserAsync(link.payUrl);
}
