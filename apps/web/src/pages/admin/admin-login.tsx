import { Navigate, useSearchParams } from 'react-router';
import { BrandLogo } from '@/components/brand-logo';
import { ForgotPasswordPage } from '@/pages/auth/forgot-password';

/** Khung trang đăng nhập khu quản trị: nền màu than như header Quản trị, không có header/footer khu mua hàng */
function AdminAuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-charcoal px-4 pt-12 pb-8 md:pt-20">
      <div className="flex items-center gap-2 text-sm font-medium text-white">
        <BrandLogo tone="inverse" />
        <span className="text-white/40">|</span>
        Quản trị
      </div>
      <div className="w-full [&>div]:px-0">{children}</div>
    </div>
  );
}

/**
 * Đường cũ /quan-tri/dang-nhap: quản trị viên nay đăng nhập chung ở /dang-nhap (chủ đồ án đổi 13/12/2026),
 * giữ returnTo để đăng nhập xong quay lại đúng trang quản trị.
 */
export function AdminLoginRedirect() {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo');
  return (
    <Navigate
      to={returnTo ? `/dang-nhap?returnTo=${encodeURIComponent(returnTo)}` : '/dang-nhap'}
      replace
    />
  );
}

/** Quên mật khẩu / đặt mật khẩu lần đầu cho nhân viên mới (thư mời dẫn tới đây); xong thì về trang đăng nhập */
export function AdminForgotPasswordPage() {
  return (
    <AdminAuthShell>
      <ForgotPasswordPage loginTo="/dang-nhap" />
    </AdminAuthShell>
  );
}
