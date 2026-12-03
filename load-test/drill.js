// Tải đều trong lúc diễn tập sự cố (tài liệu 21), chạy bằng k6:
//
//   k6 run -e BASE_URL=https://hktech.space -e PASSWORD=... -e VARIANT_ID=... load-test/drill.js
//
// Hai nhóm người dùng ảo chạy suốt DURATION (mặc định 15 phút):
//   browse: BROWSE_VUS người (mặc định 20) xem trang chủ, tìm kiếm, xem sản phẩm.
//   buy:    ORDERS_PER_MIN đơn COD mỗi phút (mặc định 6), luân phiên BUYERS tài khoản loadtest001… (mặc định 20).
// Trong lúc đó chạy infra/k8s/drill/drill.sh a|b|c|d. Kết thúc in số đơn đặt được và số yêu cầu lỗi; đối chiếu
// với bản ghi ở approval và payment bằng drill.sh verify. Dọn đơn thử: load-test/cleanup.js.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || 'demo12345';
const VARIANT_ID = __ENV.VARIANT_ID;
const BUYERS = Number(__ENV.BUYERS || 20);
const BROWSE_VUS = Number(__ENV.BROWSE_VUS || 20);
const ORDERS_PER_MIN = Number(__ENV.ORDERS_PER_MIN || 6);
const DURATION = __ENV.DURATION || '15m';
const U = `${BASE}/api/user/v1`;
const M = `${BASE}/api/market/v1`;

if (!VARIANT_ID)
  throw new Error('Thiếu VARIANT_ID: chạy loadtest prepare trước rồi truyền -e VARIANT_ID=...');

const placedOrders = new Counter('drill_orders'); // đơn đặt được
const failedOrders = new Counter('drill_failed_orders'); // không đặt được (lỗi giữa chừng)
const orderTime = new Trend('order_duration', true);

export const options = {
  scenarios: {
    browse: { executor: 'constant-vus', exec: 'browse', vus: BROWSE_VUS, duration: DURATION },
    buy: {
      executor: 'constant-arrival-rate',
      exec: 'buy',
      rate: ORDERS_PER_MIN,
      timeUnit: '1m',
      duration: DURATION,
      preAllocatedVUs: 5,
      maxVUs: 20,
    },
  },
  setupTimeout: '2m',
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const authed = (token) => ({ headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` } });

export function setup() {
  const tokens = [];
  for (let i = 1; i <= BUYERS; i++) {
    const email = `loadtest${String(i).padStart(3, '0')}@example.com`;
    const res = http.post(`${U}/auth/login`, JSON.stringify({ email, password: PASSWORD }), {
      headers: JSON_HEADERS,
    });
    if (res.status !== 200)
      throw new Error(`Đăng nhập tài khoản thử lỗi ${res.status}: ${res.body}`);
    tokens.push(res.json('accessToken'));
  }
  return { tokens };
}

export function browse() {
  const pages = [
    `${M}/home-sections`,
    `${M}/products?q=iphone&pageSize=20`,
    `${M}/products?sort=best_selling&pageSize=20`,
    `${M}/flash-sales`,
  ];
  http.get(pages[Math.floor(Math.random() * pages.length)]);
  sleep(1 + Math.random() * 2);
}

/** Một đơn COD: thêm giỏ → xem trước → đặt hàng. Lỗi bước nào cũng tính là đơn không đặt được. */
export function buy(data) {
  const token = data.tokens[exec.scenario.iterationInTest % data.tokens.length];
  const started = Date.now();
  const add = http.post(
    `${M}/cart/items`,
    JSON.stringify({ variantId: VARIANT_ID, quantity: 1 }),
    authed(token),
  );
  if (!check(add, { 'thêm vào giỏ': (r) => r.status === 201 })) return failedOrders.add(1);
  const preview = http.post(
    `${M}/checkout/preview`,
    JSON.stringify({ itemIds: [add.json('itemId')], paymentMethod: 'COD' }),
    authed(token),
  );
  if (!check(preview, { 'xem trước đơn': (r) => r.status === 201 })) return failedOrders.add(1);
  const order = http.post(
    `${M}/orders`,
    JSON.stringify({ checkoutId: preview.json('checkoutId') }),
    authed(token),
  );
  if (!check(order, { 'đặt hàng': (r) => r.status === 201 || r.status === 200 }))
    return failedOrders.add(1);
  orderTime.add(Date.now() - started);
  placedOrders.add(1);
}
