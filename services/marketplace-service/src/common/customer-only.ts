import { AppError, type AuthUser } from '@san/nest-common';

/**
 * Tài khoản quản trị là tài khoản nhân viên riêng (tài liệu 28): không thêm vào giỏ, không đặt hàng, không mở shop,
 * không đăng ký cộng tác viên, không mở chat với shop. Bộ quyền nằm sẵn trong vé đăng nhập nên không cần gọi user-service.
 */
export function assertCustomer(user: AuthUser): void {
  if (user.permissions.length > 0) {
    throw new AppError(
      403,
      'STAFF_ACCOUNT',
      'Tài khoản quản trị không dùng để mua hàng, mở shop hay làm cộng tác viên. Hãy dùng tài khoản khách riêng.',
    );
  }
}
