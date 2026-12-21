// Kịch bản thử tải Flash Sale (tài liệu 20), chạy bằng k6: https://k6.io
//
//   k6 run -e BASE_URL=https://hktech.space -e PASSWORD=... -e VARIANT_ID=... load-test/flash-sale.js
//
// Hai nhóm người dùng ảo chạy cùng lúc:
//   browse: người xem trang chủ, tìm kiếm, xem sản phẩm; tăng dần tới BROWSE_VUS (mặc định 100), giữ rồi giảm.
//   flash:  BUYERS người (mặc định 200, tài khoản loadtest001…) cùng bấm mua một lúc ở giây thứ FLASH_AT (60).
// Mỗi người mua: thêm vào giỏ → xem trước đơn (COD) → đặt hàng. Hết suất Flash thì sàn tính giá thường; đặt
// hàng đúng lúc suất vừa hết thì sàn báo CHECKOUT_CHANGED, người mua xem lại rồi đặt một lần nữa.
//
// Kết thúc: in số đơn được giá Flash. Đối chiếu bằng `loadtest.js verify`: phải đúng bằng số suất.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || 'demo12345';
const VARIANT_ID = __ENV.VARIANT_ID;
const BUYERS = Number(__ENV.BUYERS || 200);
const BROWSE_VUS = Number(__ENV.BROWSE_VUS || 100);
const FLASH_AT = Number(__ENV.FLASH_AT || 60);
const U = `${BASE}/api/user/v1`;
const M = `${BASE}/api/market/v1`;

if (!VARIANT_ID)
  throw new Error('Thiếu VARIANT_ID: chạy loadtest prepare trước rồi truyền -e VARIANT_ID=...');

// Số liệu riêng của bài thử, hiện trong bảng k6 và Grafana
const flashOrders = new Counter('flash_orders'); // đơn được giá Flash
const normalOrders = new Counter('normal_orders'); // đơn sau khi hết suất, giá thường
const checkoutChanged = new Counter('checkout_changed'); // suất vừa hết giữa lúc xem và lúc đặt
const failedOrders = new Counter('failed_orders'); // không đặt được
const orderTime = new Trend('order_duration', true); // từ bấm mua tới có đơn

// 409 (hết suất giữa chừng, giỏ đã có) là phản hồi đúng nghiệp vụ, không tính là lỗi
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 409));

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      exec: 'browse',
      startVUs: 0,
      stages: [
        { duration: '60s', target: BROWSE_VUS },
        { duration: '90s', target: BROWSE_VUS },
        { duration: '30s', target: 0 },
      ],
    },
    flash: {
      executor: 'per-vu-iterations',
      exec: 'buy',
      vus: BUYERS,
      iterations: 1,
      startTime: `${FLASH_AT}s`,
      maxDuration: '2m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{group:::xem}': ['p(95)<1500'],
    order_duration: ['p(95)<5000'],
  },
  // Đăng nhập 200 tài khoản lúc chuẩn bị mất vài chục giây
  setupTimeout: '5m',
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const authed = (token) => ({ headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` } });

/**
 * Đăng nhập trước toàn bộ người mua để lúc mở bán chỉ còn thao tác mua. Tắt luôn email đơn mua của các tài khoản
 * thử: mỗi đơn là một thư tới địa chỉ không có thật, dễ hết hạn mức gửi của hộp thư sàn.
 */
export function setup() {
  const tokens = [];
  for (let start = 1; start <= BUYERS; start += 20) {
    const batch = [];
    for (let i = start; i < Math.min(start + 20, BUYERS + 1); i++) {
      const email = `loadtest${String(i).padStart(3, '0')}@example.com`;
      batch.push([
        'POST',
        `${U}/auth/login`,
        JSON.stringify({ email, password: PASSWORD }),
        { headers: JSON_HEADERS },
      ]);
    }
    const logged = [];
    for (const res of http.batch(batch)) {
      if (res.status !== 200)
        throw new Error(`Đăng nhập tài khoản thử lỗi ${res.status}: ${res.body}`);
      logged.push(res.json('accessToken'));
    }
    const mute = logged.map((t) => [
      'PUT',
      `${U}/me/notification-settings`,
      JSON.stringify({ mutedEmailGroups: ['BUYER'] }),
      authed(t),
    ]);
    for (const res of http.batch(mute)) {
      if (res.status !== 200) throw new Error(`Tắt email tài khoản thử lỗi ${res.status}`);
    }
    tokens.push(...logged);
  }
  const product = http.get(`${M}/products?q=sac&pageSize=1`);
  return { tokens, productPath: product.status === 200 ? product.json('items.0.id') : null };
}

/** Người xem hàng: trang chủ, tìm kiếm, danh mục, chi tiết sản phẩm */
export function browse(data) {
  const pages = [
    `${M}/home-sections`,
    `${M}/products?q=iphone&pageSize=20`,
    `${M}/products?q=${encodeURIComponent('samsung galaxy')}&pageSize=20`,
    `${M}/products?sort=best_selling&pageSize=20`,
    `${M}/flash-sales`,
  ];
  http.get(pages[Math.floor(Math.random() * pages.length)], { tags: { group: '::xem' } });
  if (data.productPath) http.get(`${M}/products/${data.productPath}`, { tags: { group: '::xem' } });
  sleep(1 + Math.random() * 2);
}

/** Một người mua: thêm giỏ → xem trước COD → đặt hàng (thử lại 1 lần nếu suất vừa hết) */
export function buy(data) {
  const token = data.tokens[exec.scenario.iterationInTest];
  const started = Date.now();
  const add = http.post(
    `${M}/cart/items`,
    JSON.stringify({ variantId: VARIANT_ID, quantity: 1 }),
    authed(token),
  );
  if (!check(add, { 'thêm vào giỏ': (r) => r.status === 201 })) {
    failedOrders.add(1);
    return;
  }
  const itemId = add.json('itemId');
  for (let attempt = 0; attempt < 2; attempt++) {
    const preview = http.post(
      `${M}/checkout/preview`,
      JSON.stringify({ itemIds: [itemId], paymentMethod: 'COD' }),
      authed(token),
    );
    if (preview.status !== 201) {
      failedOrders.add(1);
      return;
    }
    const flash = !!preview.json('shops.0.items.0.flash.itemId');
    const order = http.post(
      `${M}/orders`,
      JSON.stringify({ checkoutId: preview.json('checkoutId') }),
      authed(token),
    );
    if (order.status === 201 || order.status === 200) {
      orderTime.add(Date.now() - started);
      (flash ? flashOrders : normalOrders).add(1);
      return;
    }
    if (order.status === 409) {
      checkoutChanged.add(1);
      continue;
    }
    failedOrders.add(1);
    return;
  }
  failedOrders.add(1);
}
