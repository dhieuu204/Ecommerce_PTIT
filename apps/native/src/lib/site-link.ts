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
    /^\/danh-muc\/([^/]+)$/,
    (m, q) => withQuery(`/category/${encodeURIComponent(m[1]!)}`, q, ['sort']),
  ],
  [/^\/tim-kiem$/, (_, q) => withQuery('/search', q, ['q', 'category', 'sort'])],
  [/^\/gian-hang$/, (_, q) => withQuery('/shops', q, ['q', 'official'])],
  [/^\/trang\/([a-z0-9-]+)$/, (m) => `/page/${m[1]}`],
  [
    /^\/tai-khoan\/don-mua\/([^/]+)\/tra-hang\/([^/]+)$/,
    (m) => `/account/orders/${m[1]}/return/${m[2]}`,
  ],
  [/^\/tai-khoan\/don-mua\/([^/]+)$/, (m) => `/account/orders/${m[1]}`],
  [/^\/tai-khoan\/don-mua$/, () => '/account/orders'],
  [/^\/tai-khoan\/tra-hang\/([^/]+)$/, (m) => `/account/returns/${m[1]}`],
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
  [/^\/tin-nhan\/([^/]+)$/, (m) => `/chat/${m[1]}`],
  [/^\/tin-nhan$/, () => '/chat'],
  [/^\/san-pham\/([^/]+)$/, (m, q) => withQuery(`/product/${m[1]}`, q, ['aff'])],
  [/^\/shop\/([^/]+)$/, (m, q) => withQuery(`/shop/${m[1]}`, q, ['aff'])],
  [/^\/cong-tac-vien\/dang-ky$/, () => '/affiliate-apply'],
  [/^\/cong-tac-vien\/san-pham$/, () => '/affiliate/products'],
  [/^\/cong-tac-vien\/don-hang$/, () => '/affiliate/orders'],
  [/^\/cong-tac-vien\/vi$/, () => '/affiliate/wallet'],
  [/^\/cong-tac-vien\/ho-so$/, () => '/affiliate/profile'],
  [/^\/cong-tac-vien$/, () => '/affiliate'],
  [/^\/gio-hang$/, () => '/cart'],
  // Kênh người bán
  [/^\/kenh-nguoi-ban\/tin-nhan\/([^/]+)$/, (m) => `/seller/chat/${m[1]}`],
  [/^\/kenh-nguoi-ban\/tin-nhan$/, () => '/seller/chat'],
  [/^\/kenh-nguoi-ban\/don-hang\/([^/]+)$/, (m) => `/seller/orders/${m[1]}`],
  [/^\/kenh-nguoi-ban\/don-hang$/, () => '/seller/orders'],
  [/^\/kenh-nguoi-ban\/tra-hang\/([^/]+)$/, (m) => `/seller/returns/${m[1]}`],
  [/^\/kenh-nguoi-ban\/tra-hang$/, () => '/seller/returns'],
  [/^\/kenh-nguoi-ban\/san-pham\/moi$/, () => '/seller/products/new'],
  [/^\/kenh-nguoi-ban\/san-pham\/([^/]+)$/, (m) => `/seller/products/${m[1]}`],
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
  [/^\/quan-tri\/duyet-shop\/([^/]+)$/, (m) => `/admin/shop-approvals/${m[1]}`],
  [/^\/quan-tri\/duyet-shop$/, () => '/admin/shop-approvals'],
  [/^\/quan-tri\/shop\/([^/]+)$/, (m) => `/admin/shops/${m[1]}`],
  [/^\/quan-tri\/shop$/, () => '/admin/shops'],
  [/^\/quan-tri\/bao-cao-vi-pham\/([^/]+)$/, (m) => `/admin/violation-reports/${m[1]}`],
  [/^\/quan-tri\/bao-cao-vi-pham$/, () => '/admin/violation-reports'],
  [/^\/quan-tri\/duyet-don\/([^/]+)$/, (m) => `/admin/order-checks/${m[1]}`],
  [/^\/quan-tri\/duyet-don$/, () => '/admin/order-checks'],
  [/^\/quan-tri\/don-hang\/([^/]+)$/, (m) => `/admin/orders/${m[1]}`],
  [/^\/quan-tri\/tra-hang\/([^/]+)$/, (m) => `/admin/returns/${m[1]}`],
  [/^\/quan-tri\/tranh-chap\/([^/]+)$/, (m) => `/admin/disputes/${m[1]}`],
  [/^\/quan-tri\/tranh-chap$/, () => '/admin/disputes'],
  [/^\/quan-tri\/rut-tien$/, () => '/admin/withdrawals'],
  [/^\/quan-tri\/hoan-tien$/, () => '/admin/refunds'],
  [/^\/quan-tri\/doi-soat-cod\/([^/]+)$/, (m) => `/admin/cod/${m[1]}`],
  [/^\/quan-tri$/, () => '/admin'],
];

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
