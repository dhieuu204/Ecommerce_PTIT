/**
 * Kiểm quyền giao diện (giống apps/web/src/components/guards.tsx). Chỉ để ẩn màn hình;
 * backend vẫn tự kiểm quyền từng API.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useMyAffiliate } from '@/features/affiliate/hooks';
import { useMyShop } from '@/hooks/use-my-shop';
import { hasAnyPermission, useSession } from '@/lib/auth';
import type { Permission } from '@/lib/types';
import { Button, EmptyState, ErrorState, Loading } from './ui';

/** Lời mời đăng nhập cho khách */
function LoginPrompt() {
  return (
    <EmptyState
      icon="person-circle-outline"
      title="Bạn chưa đăng nhập"
      description="Đăng nhập để dùng chức năng này."
      action={<Button title="Đăng nhập" onPress={() => router.push('/login')} />}
    />
  );
}

/** Màn hình cần đăng nhập: chưa đăng nhập thì hiện lời mời đăng nhập */
export function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.status === 'loading') return <Loading />;
  if (session.status === 'guest') return <LoginPrompt />;
  return <>{children}</>;
}

/**
 * Kênh người bán: chỉ khi shop đang hoạt động hoặc bị đình chỉ (vẫn vào sửa hàng được, quyết định P2).
 * Khách chưa đăng nhập thì mời đăng nhập (truy vấn shop chỉ chạy khi đã đăng nhập).
 */
export function RequireActiveShop({ children }: { children: ReactNode }) {
  const session = useSession();
  const shop = useMyShop();
  if (session.status === 'loading') return <Loading />;
  if (session.status === 'guest') return <LoginPrompt />;
  if (shop.isPending) return <Loading />;
  const status = shop.data?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
    return (
      <EmptyState
        icon="storefront-outline"
        title="Bạn chưa có shop đang hoạt động"
        description="Đăng ký mở shop và chờ quản trị viên duyệt để vào Kênh người bán."
        action={<Button title="Shop của tôi" onPress={() => router.replace('/account/my-shop')} />}
      />
    );
  }
  return <>{children}</>;
}

/**
 * Khu Cộng tác viên (P7): đã được duyệt (bị khóa vẫn vào xem được); chưa thì mời sang đăng ký. Dùng bên trong
 * RequireAuth.
 */
export function RequireActiveAffiliate({ children }: { children: ReactNode }) {
  const me = useMyAffiliate();
  if (me.isPending) return <Loading />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  const status = me.data.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
    return (
      <EmptyState
        icon="link-outline"
        title={status === 'PENDING' ? 'Hồ sơ đang chờ duyệt' : 'Bạn chưa là cộng tác viên'}
        description="Đăng ký cộng tác viên để lấy link tiếp thị và nhận hoa hồng."
        action={
          <Button
            title={status === 'PENDING' ? 'Xem hồ sơ' : 'Đăng ký cộng tác viên'}
            onPress={() => router.replace('/affiliate-apply')}
          />
        }
      />
    );
  }
  return <>{children}</>;
}

/** Khu quản trị: cần ít nhất một bộ quyền trong `any` (mặc định: là admin) */
export function RequirePermission({ any, children }: { any?: Permission[]; children: ReactNode }) {
  const session = useSession();
  if (session.status === 'loading') return <Loading />;
  const perms = session.status === 'user' ? session.user.permissions : [];
  const ok = any ? hasAnyPermission(perms, any) : perms.length > 0;
  if (!ok) {
    return (
      <EmptyState
        icon="lock-closed-outline"
        title="Bạn không có quyền xem mục này"
        action={
          <Button title="Về trang chủ" variant="outline" onPress={() => router.replace('/')} />
        }
      />
    );
  }
  return <>{children}</>;
}
