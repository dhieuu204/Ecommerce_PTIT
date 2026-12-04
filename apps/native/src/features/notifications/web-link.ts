/**
 * Đổi đường dẫn web (link trong thông báo, ví dụ /tai-khoan/don-mua/<id>) sang route của app.
 * Bảng theo apps/web/src/router.tsx. Không khớp thì trả null (thông báo chỉ đánh dấu đã đọc).
 */
const RULES: Array<[RegExp, (m: RegExpExecArray) => string]> = [
  // Khu mua hàng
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
  [/^\/san-pham\/([^/]+)$/, (m) => `/product/${m[1]}`],
  [/^\/shop\/([^/]+)$/, (m) => `/shop/${m[1]}`],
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
  const path =
    link
      .replace(/^https?:\/\/[^/]+/, '')
      .split(/[?#]/)[0]!
      .replace(/\/+$/, '') || '/';
  if (path === '/') return '/';
  for (const [re, to] of RULES) {
    const m = re.exec(path);
    if (m) return to(m);
  }
  return null;
}
