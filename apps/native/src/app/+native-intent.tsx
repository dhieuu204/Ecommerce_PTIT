/**
 * Cổng vào của mọi link mở app từ bên ngoài (deep link hkshop://…), expo-router gọi trước khi điều hướng.
 * Tham số màn hình (id sản phẩm, shop, đơn…) được ghép thẳng vào đường dẫn API, nên link có đoạn lạ như "..",
 * "%2F" thì về trang chủ thay vì mở, tránh app gọi nhầm API khác bằng phiên của người dùng.
 */
import { safeAppPath } from '@/lib/site-link';

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return safeAppPath(path.replace(SCHEME, '/')) ?? '/';
  } catch {
    return '/';
  }
}
