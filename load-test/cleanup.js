// Dọn đơn thử tải (tài liệu 20): mỗi tài khoản loadtest… tự hủy các đơn còn mở của mình qua API, đi đúng luồng
// hủy của người mua (trả tồn, trả suất Flash Sale, phát sự kiện), rồi bỏ món còn trong giỏ.
//
//   k6 run -e BASE_URL=https://hktech.space -e PASSWORD=... load-test/cleanup.js
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || 'demo12345';
const BUYERS = Number(__ENV.BUYERS || 200);
const VUS = 10;
const REASON = 'Đổi ý, không muốn mua nữa';
const OPEN = ['PENDING', 'TO_CONFIRM'];
const cancelled = new Counter('cancelled_shop_orders');

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 404, 409));

export const options = {
  scenarios: {
    cleanup: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: Math.ceil(BUYERS / VUS),
      maxDuration: '10m',
    },
  },
};

export default function () {
  // VU 1 dọn loadtest001, 011, 021…; VU 2 dọn 002, 012… nên không trùng
  const n = __ITER * VUS + __VU;
  if (n > BUYERS) return;
  const email = `loadtest${String(n).padStart(3, '0')}@example.com`;
  const login = http.post(
    `${BASE}/api/user/v1/auth/login`,
    JSON.stringify({ email, password: PASSWORD }),
    {
      headers: { 'Content-Type': 'application/json' },
    },
  );
  if (login.status !== 200) return;
  const params = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.json('accessToken')}`,
    },
  };
  const orders = http.get(`${BASE}/api/market/v1/orders?pageSize=50`, params);
  for (const o of orders.json('items') || []) {
    const open = (o.shopOrders || []).filter((so) => OPEN.includes(so.status));
    if (!open.length) continue;
    // Đơn trả trước chưa trả thì hủy cả đơn tổng; COD thì hủy từng đơn con
    const urls =
      o.paymentStatus === 'UNPAID'
        ? [`${BASE}/api/market/v1/orders/${o.id}/cancel`]
        : open.map((so) => `${BASE}/api/market/v1/orders/${o.id}/shop-orders/${so.id}/cancel`);
    for (const url of urls) {
      const res = http.post(url, JSON.stringify({ reason: REASON }), params);
      if (res.status >= 200 && res.status < 300) cancelled.add(1);
    }
  }
  const cart = http.get(`${BASE}/api/market/v1/cart`, params);
  const itemIds = [];
  for (const s of cart.json('shops') || []) for (const it of s.items || []) itemIds.push(it.id);
  if (itemIds.length) {
    http.post(`${BASE}/api/market/v1/cart/items/remove`, JSON.stringify({ itemIds }), params);
  }
}
