import type { Href } from 'expo-router';
import type { IconName } from '@/components/ui';
import type { Permission } from '@/lib/types';

/** Các mục của khu quản trị và bộ quyền cần có (giống apps/web/src/router.tsx, phần quan-tri) */
export const ADMIN_MENU: Array<{
  group: string;
  any: Permission[];
  items: Array<{ icon: IconName; title: string; href: Href }>;
}> = [
  {
    group: 'Kiểm duyệt',
    any: ['MODERATION'],
    items: [
      { icon: 'checkmark-done-outline', title: 'Duyệt shop', href: '/admin/shop-approvals' },
      { icon: 'storefront-outline', title: 'Quản lý shop', href: '/admin/shops' },
      { icon: 'grid-outline', title: 'Danh mục', href: '/admin/categories' },
      { icon: 'flag-outline', title: 'Báo cáo vi phạm', href: '/admin/violation-reports' },
    ],
  },
  {
    group: 'Tài chính',
    any: ['FINANCE'],
    items: [
      { icon: 'pricetags-outline', title: 'Voucher sàn', href: '/admin/vouchers' },
      { icon: 'shield-outline', title: 'Duyệt đơn (chống gian lận)', href: '/admin/order-checks' },
      { icon: 'cash-outline', title: 'Hoàn tiền', href: '/admin/refunds' },
      { icon: 'swap-horizontal-outline', title: 'Đối soát COD', href: '/admin/cod' },
      { icon: 'card-outline', title: 'Đối soát VNPay', href: '/admin/vnpay' },
      { icon: 'arrow-up-circle-outline', title: 'Rút tiền của shop', href: '/admin/withdrawals' },
      { icon: 'create-outline', title: 'Điều chỉnh ví', href: '/admin/adjustments' },
    ],
  },
  {
    group: 'Hỗ trợ',
    any: ['SUPPORT'],
    items: [
      { icon: 'receipt-outline', title: 'Đơn hàng', href: '/admin/orders' },
      { icon: 'return-down-back-outline', title: 'Trả hàng', href: '/admin/returns' },
      { icon: 'hammer-outline', title: 'Tranh chấp', href: '/admin/disputes' },
    ],
  },
  {
    group: 'Báo cáo và cấu hình',
    any: ['SYSTEM', 'FINANCE'],
    items: [
      { icon: 'bar-chart-outline', title: 'Báo cáo', href: '/admin/reports' },
      { icon: 'settings-outline', title: 'Cấu hình chính sách', href: '/admin/settings' },
    ],
  },
  {
    group: 'Hệ thống',
    any: ['SYSTEM'],
    items: [
      { icon: 'people-outline', title: 'Người dùng', href: '/admin/users' },
      { icon: 'document-text-outline', title: 'Nhật ký thao tác', href: '/admin/audit-logs' },
    ],
  },
];
