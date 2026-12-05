/**
 * Đổi đường dẫn web của sàn (link trong thông báo, banner, khối trang chủ, ví dụ /tai-khoan/don-mua/<id>) sang
 * route của app. Bảng theo apps/web/src/router.tsx. Chỉ đi tới màn hình có trong bảng: link lạ hay link ra ngoài
 * không mở gì (không mở WebView hay trình duyệt theo dữ liệu từ máy chủ).
 */
import { router, type Href } from 'expo-router';

type Query = Record<string, string>;
type Rule = [RegExp, (m: RegExpExecArray, query: Query) => string];

/** Đọc "a=1&b=x%20y" (tự viết vì URLSearchParams của React Native không đủ hàm); mã hỏng thì bỏ tham số đó */
function parseQuery(raw: string): Query {
  const out: Query = {};
  for (const part of raw.split('&')) {
    const at = part.indexOf('=');
    if (at <= 0) continue;
    try {
      const decode = (x: string) => decodeURIComponent(x.replace(/\+/g, ' '));
      out[decode(part.slice(0, at))] = decode(part.slice(at + 1));
    } catch {
      // %xx sai: bỏ qua
    }
  }
  return out;
}

/** Ghép các tham số được phép giữ lại (bỏ giá trị rỗng) vào route */
function withQuery(route: string, query: Query, keys: readonly string[]): string {
  const parts = keys
    .map((k) => [k, query[k]?.trim() ?? ''] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return parts.length ? `${route}?${parts.join('&')}` : route;
}

const RULES: Rule[] = [
  // Khu mua hàng
  [
    /^\/danh-muc\/([\w-]+)$/,
    (m, q) => withQuery(`/category/${encodeURIComponent(m[1]!)}`, q, ['sort']),
  ],
  [/^\/tim-kiem$/, (_, q) => withQuery('/search', q, ['q', 'category', 'sort'])],
  [/^\/gian-hang$/, (_, q) => withQuery('/shops', q, ['q', 'official'])],
  [/^\/trang\/([a-z0-9-]+)$/, (m) => `/page/${m[1]}`],
  [
    /^\/tai-khoan\/don-mua\/([\w-]+)\/tra-hang\/([\w-]+)$/,
    (m) => `/account/orders/${m[1]}/return/${m[2]}`,
  ],
  [/^\/tai-khoan\/don-mua\/([\w-]+)$/, (m) => `/account/orders/${m[1]}`],
  [/^\/tai-khoan\/don-mua$/, () => '/account/orders'],
  [/^\/tai-khoan\/tra-hang\/([\w-]+)$/, (m) => `/account/returns/${m[1]}`],
  [/^\/tai-khoan\/tra-hang$/, () => '/account/returns'],
  [/^\/tai-khoan\/danh-gia$/, () => '/account/reviews'],
  [/^\/tai-khoan\/yeu-thich$/, () => '/account/liked'],
  [/^\/tai-khoan\/kho-voucher$/, () => '/account/vouchers'],
  [/^\/tai-khoan\/shop-theo-doi$/, () => '/account/followed-shops'],
  [/^\/tai-khoan\/thong-bao$/, () => '/notifications'],
  [/^\/tai-khoan\/shop\/dang-ky$/, () => '/account/shop-apply'],
  [/^\/tai-khoan\/shop$/, () => '/account/my-shop'],
  [/^\/tai-khoan\/bao-cao-vi-pham$/, () => '/account/violation-reports'],
  [/^\/tai-khoan\/ho-so$/, () => '/account/profile'],
  [/^\/tai-khoan\/dia-chi$/, () => '/account/addresses'],
  [/^\/tai-khoan\/mat-khau$/, () => '/account/password'],
  [/^\/tai-khoan$/, () => '/account'],
  [/^\/tin-nhan\/([\w-]+)$/, (m) => `/chat/${m[1]}`],
  [/^\/tin-nhan$/, () => '/chat'],
  [/^\/san-pham\/([\w-]+)$/, (m, q) => withQuery(`/product/${m[1]}`, q, ['aff'])],
  [/^\/shop\/([\w-]+)$/, (m, q) => withQuery(`/shop/${m[1]}`, q, ['aff'])],
  [/^\/cong-tac-vien\/dang-ky$/, () => '/affiliate-apply'],
  [/^\/cong-tac-vien\/san-pham$/, () => '/affiliate/products'],
  [/^\/cong-tac-vien\/don-hang$/, () => '/affiliate/orders'],
  [/^\/cong-tac-vien\/vi$/, () => '/affiliate/wallet'],
  [/^\/cong-tac-vien\/ho-so$/, () => '/affiliate/profile'],
  [/^\/cong-tac-vien$/, () => '/affiliate'],
  [/^\/gio-hang$/, () => '/cart'],
  // Kênh người bán
  [/^\/kenh-nguoi-ban\/tin-nhan\/([\w-]+)$/, (m) => `/seller/chat/${m[1]}`],
  [/^\/kenh-nguoi-ban\/tin-nhan$/, () => '/seller/chat'],
  [/^\/kenh-nguoi-ban\/don-hang\/([\w-]+)$/, (m) => `/seller/orders/${m[1]}`],
  [/^\/kenh-nguoi-ban\/don-hang$/, () => '/seller/orders'],
  [/^\/kenh-nguoi-ban\/tra-hang\/([\w-]+)$/, (m) => `/seller/returns/${m[1]}`],
  [/^\/kenh-nguoi-ban\/tra-hang$/, () => '/seller/returns'],
  [/^\/kenh-nguoi-ban\/san-pham\/moi$/, () => '/seller/products/new'],
  [/^\/kenh-nguoi-ban\/san-pham\/([\w-]+)$/, (m) => `/seller/products/${m[1]}`],
  [/^\/kenh-nguoi-ban\/san-pham$/, () => '/seller/products'],
  [/^\/kenh-nguoi-ban\/cai-dat-ban-hang$/, () => '/seller/sales-settings'],
  [/^\/kenh-nguoi-ban\/trang-shop$/, () => '/seller/shop-page'],
  [/^\/kenh-nguoi-ban\/flash-sale$/, () => '/seller/flash-sales'],
  [/^\/kenh-nguoi-ban\/tiep-thi-lien-ket$/, () => '/seller/affiliate'],
  [/^\/kenh-nguoi-ban\/voucher$/, () => '/seller/vouchers'],
  [/^\/kenh-nguoi-ban\/danh-gia$/, () => '/seller/reviews'],
  [/^\/kenh-nguoi-ban\/ho-so-shop$/, () => '/seller/shop-profile'],
  [/^\/kenh-nguoi-ban\/tai-chinh$/, () => '/seller/finance'],
  [/^\/kenh-nguoi-ban\/bao-cao$/, () => '/seller/reports'],
  [/^\/kenh-nguoi-ban$/, () => '/seller'],
  // Quản trị
  [/^\/quan-tri\/duyet-shop\/([\w-]+)$/, (m) => `/admin/shop-approvals/${m[1]}`],
  [/^\/quan-tri\/duyet-shop$/, () => '/admin/shop-approvals'],
  [/^\/quan-tri\/shop\/([\w-]+)$/, (m) => `/admin/shops/${m[1]}`],
  [/^\/quan-tri\/shop$/, () => '/admin/shops'],
  [/^\/quan-tri\/bao-cao-vi-pham\/([\w-]+)$/, (m) => `/admin/violation-reports/${m[1]}`],
  [/^\/quan-tri\/bao-cao-vi-pham$/, () => '/admin/violation-reports'],
  [/^\/quan-tri\/duyet-don\/([\w-]+)$/, (m) => `/admin/order-checks/${m[1]}`],
  [/^\/quan-tri\/duyet-don$/, () => '/admin/order-checks'],
  [/^\/quan-tri\/don-hang\/([\w-]+)$/, (m) => `/admin/orders/${m[1]}`],
  [/^\/quan-tri\/tra-hang\/([\w-]+)$/, (m) => `/admin/returns/${m[1]}`],
  [/^\/quan-tri\/tranh-chap\/([\w-]+)$/, (m) => `/admin/disputes/${m[1]}`],
  [/^\/quan-tri\/tranh-chap$/, () => '/admin/disputes'],
  [/^\/quan-tri\/rut-tien$/, () => '/admin/withdrawals'],
  [/^\/quan-tri\/hoan-tien$/, () => '/admin/refunds'],
  [/^\/quan-tri\/doi-soat-cod\/([\w-]+)$/, (m) => `/admin/cod/${m[1]}`],
  [/^\/quan-tri$/, () => '/admin'],
];

/** Một đoạn đường dẫn an toàn: chữ, số, gạch dưới, gạch nối (id là UUID, slug viết thường) */
const SAFE_SEGMENT = /^[\w-]+$/;

/**
 * Lọc đường dẫn màn hình nhận từ ngoài app (deep link hkshop://…, sau này cả App Links): mỗi đoạn phải an toàn,
 * không có "..", "%2F" hay ký tự lạ, vì tham số màn hình được ghép thẳng vào đường dẫn API. Sai thì null.
 */
export function safeAppPath(path: string): string | null {
  const [rawPath = '', query = ''] = path.split('#')[0]!.split(/\?(.*)/s);
  const segments = rawPath.split('/').filter(Boolean);
  if (!segments.every((x) => SAFE_SEGMENT.test(x))) return null;
  return `/${segments.join('/')}${query ? `?${query}` : ''}`;
}

export function webLinkToRoute(link: string | null | undefined): string | null {
  if (!link) return null;
  const [rawPath = '', rawQuery = ''] = link
    .trim()
    .replace(/^https?:\/\/[^/]+/, '')
    .split('#')[0]!
    .split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  if (path === '/') return '/';
  const query = parseQuery(rawQuery);
  for (const [re, to] of RULES) {
    const m = re.exec(path);
    if (m) return to(m, query);
  }
  return null;
}

/** Mở link của sàn trong app; trả false khi app chưa có màn hình tương ứng */
export function openSiteLink(link: string | null | undefined): boolean {
  const to = webLinkToRoute(link);
  if (!to) return false;
  router.push(to as Href);
  return true;
}
