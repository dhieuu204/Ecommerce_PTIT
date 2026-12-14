import { useMarketConfig } from '@/hooks/use-public-config';
import { useCurrentUser } from '@/lib/auth';
import type { Permission } from '@/lib/types';
import { ConsoleLayout, type ConsoleMenuGroup } from './console-layout';

export const PERMISSION_LABELS: Record<Permission, string> = {
  MODERATION: 'Kiểm duyệt',
  SUPPORT: 'Hỗ trợ',
  FINANCE: 'Tài chính / rủi ro',
  SYSTEM: 'Hệ thống',
};

/** Nhóm menu admin: mỗi mục hiện khi admin có ít nhất một bộ quyền trong `any` */
type AdminMenuGroup = {
  title: string;
  items: Array<{
    to: string;
    label: string;
    any: Permission[];
    end?: boolean;
    /** Chỉ hiện khi vận chuyển chạy mô phỏng hoặc GHN môi trường dev (trang thử GHN) */
    carrierTest?: boolean;
  }>;
};

/** Menu theo bộ quyền: admin chỉ thấy mục mình có quyền */
const GROUPS: AdminMenuGroup[] = [
  {
    title: '',
    items: [
      {
        to: '/quan-tri',
        label: 'Tổng quan',
        any: ['MODERATION', 'SUPPORT', 'FINANCE', 'SYSTEM'],
        end: true,
      },
    ],
  },
  {
    title: 'Kiểm duyệt',
    items: [
      { to: '/quan-tri/duyet-shop', label: 'Duyệt shop', any: ['MODERATION'] },
      { to: '/quan-tri/shop', label: 'Quản lý shop', any: ['MODERATION'] },
      { to: '/quan-tri/duyet-ctv', label: 'Duyệt cộng tác viên', any: ['MODERATION'] },
      { to: '/quan-tri/cong-tac-vien', label: 'Cộng tác viên', any: ['MODERATION'] },
      { to: '/quan-tri/bao-cao-vi-pham', label: 'Báo cáo vi phạm', any: ['MODERATION'] },
      { to: '/quan-tri/san-pham', label: 'Sản phẩm', any: ['MODERATION'] },
      { to: '/quan-tri/danh-gia', label: 'Đánh giá', any: ['MODERATION'] },
      { to: '/quan-tri/danh-muc', label: 'Danh mục', any: ['MODERATION'] },
      { to: '/quan-tri/thuong-hieu', label: 'Thương hiệu', any: ['MODERATION'] },
    ],
  },
  {
    title: 'Hỗ trợ',
    items: [
      { to: '/quan-tri/don-hang', label: 'Đơn hàng', any: ['SUPPORT'] },
      { to: '/quan-tri/tra-hang', label: 'Trả hàng', any: ['SUPPORT'] },
      { to: '/quan-tri/tranh-chap', label: 'Tranh chấp', any: ['SUPPORT'] },
      { to: '/quan-tri/thu-ghn', label: 'Thử GHN', any: ['SUPPORT'], carrierTest: true },
    ],
  },
  {
    title: 'Tài chính',
    items: [
      { to: '/quan-tri/duyet-don', label: 'Duyệt đơn lớn', any: ['FINANCE'] },
      { to: '/quan-tri/hoan-tien', label: 'Hoàn tiền', any: ['FINANCE'] },
      { to: '/quan-tri/rut-tien', label: 'Rút tiền', any: ['FINANCE'] },
      { to: '/quan-tri/dieu-chinh-vi', label: 'Điều chỉnh ví', any: ['FINANCE'] },
      { to: '/quan-tri/doi-soat-cod', label: 'Đối soát COD', any: ['FINANCE'] },
      { to: '/quan-tri/doi-soat-vnpay', label: 'Đối soát VNPay', any: ['FINANCE'] },
      { to: '/quan-tri/voucher', label: 'Voucher sàn', any: ['FINANCE'] },
    ],
  },
  {
    title: 'Nội dung sàn',
    items: [
      { to: '/quan-tri/trang-chu', label: 'Trang chủ', any: ['SYSTEM'] },
      { to: '/quan-tri/banner', label: 'Banner', any: ['SYSTEM'] },
      { to: '/quan-tri/flash-sale', label: 'Flash Sale', any: ['SYSTEM', 'MODERATION'] },
      { to: '/quan-tri/trang-noi-dung', label: 'Trang nội dung', any: ['SYSTEM'] },
      { to: '/quan-tri/thong-tin-san', label: 'Thông tin sàn', any: ['SYSTEM'] },
    ],
  },
  {
    title: 'Hệ thống',
    items: [
      { to: '/quan-tri/thong-bao', label: 'Thông báo gửi nhóm', any: ['SYSTEM'] },
      { to: '/quan-tri/ly-do', label: 'Danh sách lý do', any: ['SYSTEM'] },
      { to: '/quan-tri/cau-hinh', label: 'Cấu hình chính sách', any: ['SYSTEM', 'FINANCE'] },
      { to: '/quan-tri/nguoi-dung', label: 'Người dùng và quyền', any: ['SYSTEM'] },
      { to: '/quan-tri/nhat-ky', label: 'Nhật ký thao tác', any: ['SYSTEM'] },
      { to: '/quan-tri/suc-khoe-he-thong', label: 'Sức khỏe hệ thống', any: ['SYSTEM'] },
      { to: '/quan-tri/tro-ly-ai', label: 'Trợ lý AI', any: ['SYSTEM'] },
    ],
  },
  {
    title: 'Báo cáo',
    items: [{ to: '/quan-tri/bao-cao', label: 'Báo cáo của sàn', any: ['SYSTEM', 'FINANCE'] }],
  },
];

/** Menu của một admin: bỏ mục không có quyền, bỏ nhóm rỗng */
function menuFor(perms: Permission[], carrierTest: boolean): ConsoleMenuGroup[] {
  return GROUPS.map((g) => ({
    title: g.title,
    items: g.items
      .filter((i) => i.any.some((p) => perms.includes(p)))
      .filter((i) => carrierTest || !i.carrierTest)
      .map(({ to, label, end }) => ({ to, label, end })),
  })).filter((g) => g.items.length > 0);
}

export function AdminLayout() {
  const user = useCurrentUser();
  const perms = user?.permissions ?? [];
  const shipping = useMarketConfig()?.shipping;
  const carrierTest = !!shipping && (shipping.simulated || shipping.sandbox);
  return (
    <ConsoleLayout
      area="Quản trị"
      tone="admin"
      menuArea="admin"
      menu={menuFor(perms, carrierTest)}
      headerInfo={<>Quyền: {perms.map((p) => PERMISSION_LABELS[p]).join(' · ')}</>}
    />
  );
}
