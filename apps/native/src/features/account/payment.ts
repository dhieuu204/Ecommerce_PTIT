/** Thanh toán lại đơn VNPay (giống startPayment/openPayUrl của bản web, pages/checkout/checkout.tsx) */
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { API, api, ApiError } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import type { PaymentLink } from '@/lib/order-types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lấy link thanh toán (đơn vừa đặt có thể chưa sẵn sàng vài giây: thử lại) */
export async function startPayment(orderId: string): Promise<PaymentLink> {
  const key = Crypto.randomUUID();
  for (let i = 0; ; i++) {
    try {
      return await api<PaymentLink>(`${API.market}/orders/${orderId}/pay`, { method: 'POST', idempotencyKey: key });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ORDER_NOT_READY' && i < 8) {
        await sleep(800);
        continue;
      }
      throw e;
    }
  }
}

/**
 * Mở trang thanh toán (VNPay sandbox hoặc trang mô phỏng của sàn) trong trình duyệt của app.
 * Đóng trình duyệt thì quay lại app; màn hình tự tải lại trạng thái đơn.
 */
export async function openPayUrl(payUrl: string) {
  const url = payUrl.startsWith('/') ? SERVER_URL + payUrl : payUrl.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(:\d+)?/, (m) => (SERVER_URL.includes('localhost') ? m : SERVER_URL));
  await WebBrowser.openBrowserAsync(url);
}
