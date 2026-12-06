import { useEffect, useRef } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { UserAvatar } from '@/components/user-avatar';
import { useCurrentUser, useIsStaff } from '@/lib/auth';
import { cn } from '@/lib/utils';

const MENU = [
  { to: '/tai-khoan/don-mua', label: 'Đơn mua' },
  { to: '/tai-khoan/tra-hang', label: 'Trả hàng/Hoàn tiền' },
  { to: '/tai-khoan/kho-voucher', label: 'Kho voucher' },
  { to: '/tai-khoan/danh-gia', label: 'Đánh giá của tôi' },
  { to: '/tai-khoan/yeu-thich', label: 'Sản phẩm yêu thích' },
  { to: '/tai-khoan/shop-theo-doi', label: 'Shop đang theo dõi' },
  { to: '/tai-khoan/thong-bao', label: 'Thông báo' },
  { to: '/tai-khoan/ho-so', label: 'Hồ sơ của tôi' },
  { to: '/tai-khoan/mat-khau', label: 'Đổi mật khẩu' },
  { to: '/tai-khoan/dia-chi', label: 'Sổ địa chỉ' },
  { to: '/tai-khoan/shop', label: 'Shop của tôi' },
  { to: '/tai-khoan/bao-cao-vi-pham', label: 'Báo cáo vi phạm' },
];

/** Tài khoản quản trị chỉ có hồ sơ và mật khẩu ở đây (tài liệu 28) */
const STAFF_MENU = MENU.filter((m) => ['/tai-khoan/ho-so', '/tai-khoan/mat-khau'].includes(m.to));

/**
 * Tài khoản của tôi (docs/so-do/07 mục A2): menu trái + nội dung. Điện thoại: menu thành hàng nút cuộn ngang.
 */
export function AccountLayout() {
  const user = useCurrentUser();
  const staff = useIsStaff();
  const location = useLocation();
  const menu = staff ? STAFF_MENU : MENU;
  const navRef = useRef<HTMLElement>(null);
  // Điện thoại: hàng nút cuộn ngang, cuộn mục đang mở vào giữa cho dễ thấy
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (nav && active && nav.scrollWidth > nav.clientWidth) {
      const offset = active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
      nav.scrollLeft += offset - (nav.clientWidth - active.offsetWidth) / 2;
    }
  }, [location.pathname]);
  if (staff && !menu.some((m) => m.to === location.pathname)) {
    return <Navigate to="/tai-khoan/ho-so" replace />;
  }
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 md:grid-cols-[260px_minmax(0,1fr)] md:py-10">
      <aside className="md:sticky md:top-28 md:self-start">
        <div className="rounded-2xl bg-card p-4 shadow-[0_1px_2px_rgba(15,26,61,0.04)] md:p-5">
          {user && (
            <div className="flex items-center gap-3 border-b pb-4">
              <UserAvatar name={user.fullName} src={user.avatarUrl} />
              <div className="min-w-0">
                <div className="truncate font-semibold text-charcoal">{user.fullName}</div>
                <div className="truncate text-xs text-muted-foreground">{user.email}</div>
              </div>
            </div>
          )}
          <nav
            ref={navRef}
            className="-mx-1 mt-3 flex gap-2 overflow-x-auto pb-1 md:mx-0 md:flex-col md:gap-1 md:overflow-visible"
          >
            {menu.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'shrink-0 rounded-lg border px-4 py-2 text-sm whitespace-nowrap transition md:border-0 md:px-3',
                    isActive
                      ? 'border-navy bg-champagne-50 font-semibold text-navy'
                      : 'border-ink/15 text-ink hover:text-navy md:hover:bg-page',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>
      <section className="min-w-0">
        <Outlet />
      </section>
    </div>
  );
}
