import { IconLoader2 } from '@tabler/icons-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useMyAffiliate } from '@/hooks/use-my-affiliate';
import { useMyShop } from '@/hooks/use-my-shop';
import { hasAnyPermission, useIsStaff, useSession } from '@/lib/auth';
import type { Permission } from '@/lib/types';

export function FullPageSpinner() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
      <IconLoader2 className="size-6 animate-spin" />
    </div>
  );
}

/**
 * Trang cần đăng nhập: chưa đăng nhập thì sang trang đăng nhập rồi quay lại. Khu quản trị có trang đăng nhập
 * riêng /quan-tri/dang-nhap (tài liệu 28).
 */
export function RequireAuth() {
  const session = useSession();
  const location = useLocation();
  if (session.status === 'loading') return <FullPageSpinner />;
  if (session.status === 'guest') {
    const returnTo = location.pathname + location.search;
    const login = location.pathname.startsWith('/quan-tri') ? '/quan-tri/dang-nhap' : '/dang-nhap';
    return <Navigate to={`${login}?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }
  return <Outlet />;
}

/** Việc của khách (giỏ, đặt hàng, chat, đăng ký CTV): tài khoản quản trị về khu Quản trị (tài liệu 28) */
export function RequireCustomer() {
  const staff = useIsStaff();
  return staff ? <Navigate to="/quan-tri" replace /> : <Outlet />;
}

/** Kênh người bán: chỉ khi shop đang hoạt động; chưa có thì về "Shop của tôi" */
export function RequireActiveShop() {
  const shop = useMyShop();
  const staff = useIsStaff();
  if (staff) return <Navigate to="/quan-tri" replace />;
  if (shop.isPending) return <FullPageSpinner />;
  // Shop bị đình chỉ vẫn vào được để sửa hàng (quyết định P2); trang sẽ hiện thông báo đình chỉ
  const status = shop.data?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED')
    return <Navigate to="/tai-khoan/shop" replace />;
  return <Outlet />;
}

/** Khu Cộng tác viên (P7): đã được duyệt (bị khóa vẫn vào xem được); chưa thì về trang đăng ký */
export function RequireActiveAffiliate() {
  const me = useMyAffiliate();
  const staff = useIsStaff();
  if (staff) return <Navigate to="/quan-tri" replace />;
  if (me.isPending) return <FullPageSpinner />;
  const status = me.data?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
    return <Navigate to="/cong-tac-vien/dang-ky" replace />;
  }
  return <Outlet />;
}

/**
 * Khu quản trị: cần ít nhất một bộ quyền trong `any` (mặc định: là admin). Đây chỉ là ẩn giao diện;
 * backend vẫn tự kiểm quyền từng API.
 */
export function RequirePermission({ any }: { any?: Permission[] }) {
  const session = useSession();
  if (session.status === 'loading') return <FullPageSpinner />;
  const perms = session.status === 'user' ? session.user.permissions : [];
  const ok = any ? hasAnyPermission(perms, any) : perms.length > 0;
  return ok ? <Outlet /> : <Navigate to="/" replace />;
}
