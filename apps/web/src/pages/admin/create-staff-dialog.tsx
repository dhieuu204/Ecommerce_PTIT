import { IconLoader2, IconUserPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { EMAIL_PATTERN } from '@/components/form-bits';
import { PERMISSION_LABELS } from '@/components/layout/admin-layout';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { AdminUserDetail } from '@/lib/admin-types';
import { API, api } from '@/lib/api';
import { showApiError } from '@/lib/form';
import type { Permission } from '@/lib/types';

const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as Permission[];

interface StaffForm {
  email: string;
  fullName: string;
  reason: string;
}

/**
 * Tạo tài khoản nhân viên quản trị (tài liệu 28): email riêng chưa đăng ký, họ tên, bộ quyền, lý do. Server gửi thư
 * mời đặt mật khẩu ở /quan-tri/quen-mat-khau; thư lỗi thì báo để admin nhắn tay.
 */
export function CreateStaffDialog({ onCreated }: { onCreated: (id: string) => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [perms, setPerms] = useState<Permission[]>([]);
  const [permError, setPermError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StaffForm>({ defaultValues: { email: '', fullName: '', reason: '' } });

  const close = () => {
    setOpen(false);
    reset();
    setPerms([]);
    setPermError(null);
  };

  const onSubmit = handleSubmit(async (v) => {
    if (perms.length === 0) {
      setPermError('Chọn ít nhất một bộ quyền.');
      return;
    }
    try {
      const staff = await api<AdminUserDetail & { inviteSent: boolean }>(
        `${API.user}/admin/users/staff`,
        {
          method: 'POST',
          body: {
            email: v.email.trim(),
            fullName: v.fullName.trim(),
            permissions: ALL_PERMISSIONS.filter((p) => perms.includes(p)),
            reason: v.reason.trim(),
          },
        },
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'], exact: false });
      if (staff.inviteSent) toast.success(`Đã tạo tài khoản và gửi thư mời tới ${staff.email}.`);
      else
        toast.warning(
          `Đã tạo tài khoản nhưng chưa gửi được thư mời. Nhắn ${staff.email} vào /quan-tri/quen-mat-khau để đặt mật khẩu.`,
        );
      close();
      onCreated(staff.id);
    } catch (e) {
      showApiError(e, setError);
    }
  });

  return (
    <>
      <Button className="rounded-lg" onClick={() => setOpen(true)}>
        <IconUserPlus /> Thêm nhân viên
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm nhân viên quản trị</DialogTitle>
            <DialogDescription>
              Tài khoản riêng cho việc quản trị, không mua hàng hay mở shop. Nhân viên nhận thư mời
              để tự đặt mật khẩu.
            </DialogDescription>
          </DialogHeader>
          <form id="create-staff" onSubmit={onSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="staff-email" className="text-sm font-medium text-ink">
                Email<span className="text-destructive">*</span>
              </label>
              <Input
                id="staff-email"
                type="email"
                autoComplete="off"
                aria-invalid={!!errors.email}
                className="rounded-lg bg-white"
                {...register('email', {
                  required: 'Vui lòng nhập email.',
                  pattern: { value: EMAIL_PATTERN, message: 'Email không hợp lệ.' },
                })}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="staff-name" className="text-sm font-medium text-ink">
                Họ tên<span className="text-destructive">*</span>
              </label>
              <Input
                id="staff-name"
                autoComplete="off"
                maxLength={100}
                aria-invalid={!!errors.fullName}
                className="rounded-lg bg-white"
                {...register('fullName', {
                  validate: (s) => s.trim().length > 0 || 'Vui lòng nhập họ tên.',
                })}
              />
              {errors.fullName && (
                <p className="text-xs text-destructive">{errors.fullName.message}</p>
              )}
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-ink">
                Bộ quyền<span className="text-destructive">*</span>
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {ALL_PERMISSIONS.map((p) => (
                  <label
                    key={p}
                    htmlFor={`staff-perm-${p}`}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <Checkbox
                      id={`staff-perm-${p}`}
                      checked={perms.includes(p)}
                      onCheckedChange={(v) => {
                        setPermError(null);
                        setPerms((cur) => (v ? [...cur, p] : cur.filter((x) => x !== p)));
                      }}
                    />
                    {PERMISSION_LABELS[p]}
                  </label>
                ))}
              </div>
              {permError && <p className="text-xs text-destructive">{permError}</p>}
            </fieldset>
            <div className="space-y-1.5">
              <label htmlFor="staff-reason" className="text-sm font-medium text-ink">
                Lý do<span className="text-destructive">*</span>
              </label>
              <Textarea
                id="staff-reason"
                rows={2}
                maxLength={500}
                placeholder="Ví dụ: Nhân viên mới phụ trách kiểm duyệt shop"
                aria-invalid={!!errors.reason}
                className="rounded-lg bg-white"
                {...register('reason', {
                  validate: (s) => s.trim().length > 0 || 'Vui lòng nhập lý do.',
                })}
              />
              {errors.reason && <p className="text-xs text-destructive">{errors.reason.message}</p>}
            </div>
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={close} disabled={isSubmitting}>
              Hủy
            </Button>
            <Button type="submit" form="create-staff" disabled={isSubmitting}>
              {isSubmitting && <IconLoader2 className="animate-spin" />}
              Tạo tài khoản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
