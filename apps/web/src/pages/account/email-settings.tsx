import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationGroup, Permission } from '@san/shared';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { API, api } from '@/lib/api';
import { AccountCard } from './account-parts';

interface NotificationSettings {
  mutedEmailGroups: NotificationGroup[];
}

const KEY = ['me', 'notification-settings'] as const;

/** Các nhóm email người dùng tự tắt (docs/phan-tich/26-quyet-dinh-thong-bao-day-du.md) */
const GROUPS: Array<{ group: NotificationGroup; label: string; hint: string }> = [
  {
    group: 'BUYER',
    label: 'Đơn mua',
    hint: 'Đặt hàng thành công, đã thanh toán, đã giao, đơn bị hủy, đã hoàn tiền',
  },
  {
    group: 'SELLER',
    label: 'Bán hàng',
    hint: 'Đơn mới, khách xin hủy, yêu cầu trả hàng, khiếu nại, kết quả duyệt shop, rút tiền',
  },
  {
    group: 'AFFILIATE',
    label: 'Cộng tác viên',
    hint: 'Kết quả duyệt hồ sơ, rút tiền hoa hồng',
  },
  {
    group: 'ADMIN',
    label: 'Quản trị',
    hint: 'Việc chờ bạn duyệt theo bộ quyền: đơn lớn, rút tiền, hồ sơ shop, tranh chấp, sự kiện kẹt',
  },
];

/**
 * Email thông báo (tài liệu 26): bật/tắt từng nhóm. Thông báo trong app luôn có; thư bảo mật (mã xác minh, đổi
 * email) luôn gửi. Nhóm "Quản trị" chỉ hiện với tài khoản có bộ quyền admin.
 */
export function EmailSettingsCard({ permissions }: { permissions: Permission[] }) {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: KEY,
    queryFn: () => api<NotificationSettings>(`${API.user}/me/notification-settings`),
  });
  const save = useMutation({
    mutationFn: (muted: NotificationGroup[]) =>
      api<NotificationSettings>(`${API.user}/me/notification-settings`, {
        method: 'PUT',
        body: { mutedEmailGroups: muted },
      }),
    onSuccess: (data) => {
      qc.setQueryData(KEY, data);
      toast.success('Đã lưu cài đặt email.');
    },
    onError: (e) => toast.error(e.message),
  });

  // Tài khoản quản trị chỉ nhận thư việc chờ của admin; tài khoản khách không có nhóm này (tài liệu 28)
  const groups = GROUPS.filter((g) => (g.group === 'ADMIN') === permissions.length > 0);
  const muted = settings.data?.mutedEmailGroups ?? [];
  const toggle = (group: NotificationGroup, receive: boolean) =>
    save.mutate(receive ? muted.filter((g) => g !== group) : [...muted, group]);

  return (
    <AccountCard
      title="Email thông báo"
      description="Thông báo trong app luôn có. Thư bảo mật như mã xác minh, đổi email luôn được gửi."
    >
      {settings.isPending ? (
        <div className="space-y-3">
          {groups.map((g) => (
            <Skeleton key={g.group} className="h-12 w-full" />
          ))}
        </div>
      ) : settings.isError ? (
        <p className="text-sm text-muted-foreground">{settings.error.message}</p>
      ) : (
        <ul className="divide-y">
          {groups.map((g) => (
            <li key={g.group} className="flex items-start justify-between gap-4 py-3 first:pt-0">
              <label htmlFor={`email-${g.group}`} className="min-w-0 cursor-pointer">
                <span className="block text-sm font-medium text-charcoal">{g.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{g.hint}</span>
              </label>
              <Switch
                id={`email-${g.group}`}
                checked={!muted.includes(g.group)}
                disabled={save.isPending}
                onCheckedChange={(on) => toggle(g.group, on)}
              />
            </li>
          ))}
        </ul>
      )}
    </AccountCard>
  );
}
