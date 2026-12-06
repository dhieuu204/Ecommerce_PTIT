import {
  IconAffiliate,
  IconBuildingStore,
  IconHeart,
  IconKey,
  IconLogout,
  IconReceipt,
  IconShieldCheck,
  IconShoppingBag,
  IconStar,
  IconUser,
  type Icon,
} from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/user-avatar';
import { useMyAffiliate } from '@/hooks/use-my-affiliate';
import { useMyShop } from '@/hooks/use-my-shop';
import { logout, useCurrentUser } from '@/lib/auth';
import { cn } from '@/lib/utils';

/** Khu đang đứng: menu chỉ hiện việc của khu đó (tài liệu 28) */
export type MenuArea = 'shop' | 'seller' | 'affiliate' | 'admin';

type Item = { to: string; icon: Icon; label: string };

/** Các mục menu theo khu và loại tài khoản */
function menuItems(
  area: MenuArea,
  staff: boolean,
  shopActive: boolean,
  affiliateActive: boolean,
): Item[] {
  const profile: Item = { to: '/tai-khoan/ho-so', icon: IconUser, label: 'Hồ sơ tài khoản' };
  // Tài khoản quản trị: không mua, không bán, không làm CTV
  if (staff) {
    return [
      area === 'admin'
        ? { to: '/', icon: IconShoppingBag, label: 'Xem trang sàn' }
        : { to: '/quan-tri', icon: IconShieldCheck, label: 'Quản trị' },
      profile,
      { to: '/tai-khoan/mat-khau', icon: IconKey, label: 'Đổi mật khẩu' },
    ];
  }
  const seller: Item = shopActive
    ? { to: '/kenh-nguoi-ban', icon: IconBuildingStore, label: 'Kênh người bán' }
    : { to: '/tai-khoan/shop', icon: IconBuildingStore, label: 'Mở shop' };
  const affiliate: Item = affiliateActive
    ? { to: '/cong-tac-vien', icon: IconAffiliate, label: 'Cộng tác viên' }
    : { to: '/cong-tac-vien/dang-ky', icon: IconAffiliate, label: 'Đăng ký cộng tác viên' };
  const home: Item = { to: '/', icon: IconShoppingBag, label: 'Về trang mua hàng' };
  if (area === 'seller') return [home, ...(affiliateActive ? [affiliate] : []), profile];
  if (area === 'affiliate') return [home, ...(shopActive ? [seller] : []), profile];
  return [
    { to: '/tai-khoan/ho-so', icon: IconUser, label: 'Tài khoản của tôi' },
    { to: '/tai-khoan/don-mua', icon: IconReceipt, label: 'Đơn mua' },
    { to: '/tai-khoan/danh-gia', icon: IconStar, label: 'Đánh giá của tôi' },
    { to: '/tai-khoan/yeu-thich', icon: IconHeart, label: 'Sản phẩm yêu thích' },
    seller,
    affiliate,
  ];
}

/**
 * Menu tài khoản ở góc phải header. Mục theo khu đang đứng (khu mua hàng, Kênh người bán, Cộng tác viên, Quản trị)
 * và theo loại tài khoản: tài khoản quản trị chỉ có Quản trị, hồ sơ, đổi mật khẩu.
 * tone: shop = header cam khu mua hàng (icon có chữ như các nút bên cạnh); dark/light = các khu còn lại.
 */
export function UserMenu({
  tone = 'dark',
  area = 'shop',
}: {
  tone?: 'dark' | 'light' | 'shop';
  area?: MenuArea;
}) {
  const user = useCurrentUser();
  const staff = !!user && user.permissions.length > 0;
  const shop = useMyShop();
  const affiliate = useMyAffiliate();
  const navigate = useNavigate();
  if (!user) return null;
  const shopActive = shop.data?.status === 'ACTIVE' || shop.data?.status === 'SUSPENDED';
  const affiliateActive =
    affiliate.data?.status === 'ACTIVE' || affiliate.data?.status === 'SUSPENDED';
  const items = menuItems(area, staff, shopActive, affiliateActive);

  return (
    <DropdownMenu>
      {tone === 'shop' ? (
        <DropdownMenuTrigger
          aria-label={`Tài khoản ${user.fullName}`}
          className="flex flex-col items-center gap-1 rounded-xl px-1.5 py-1 text-xs font-medium text-white outline-none transition hover:opacity-80 focus-visible:ring-2 focus-visible:ring-white/70 sm:px-2"
        >
          <span className="flex size-8 items-center justify-center md:size-7">
            {/* Ảnh đại diện (Test 3, NM-01); chưa có ảnh thì chữ cái đầu tên, nền trắng cho nổi trên header cam */}
            <UserAvatar
              name={user.fullName}
              src={user.avatarUrl}
              className="size-7 bg-white text-[11px] text-navy ring-2 ring-white/70 md:size-6"
            />
          </span>
          <span className="hidden whitespace-nowrap lg:block">Tài khoản</span>
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          className={cn(
            'flex items-center gap-2 rounded-lg p-1 pr-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-champagne',
            tone === 'dark' ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-ivory-200',
          )}
        >
          <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-8 text-xs" />
          <span className="hidden max-w-32 truncate font-medium md:inline">{user.fullName}</span>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate font-semibold text-navy">{user.fullName}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.map(({ to, icon: ItemIcon, label }) => (
          <DropdownMenuItem key={to} asChild>
            <Link to={to}>
              <ItemIcon /> {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await logout();
            toast.success('Đã đăng xuất.');
            navigate(staff ? '/quan-tri/dang-nhap' : '/');
          }}
        >
          <IconLogout /> Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
