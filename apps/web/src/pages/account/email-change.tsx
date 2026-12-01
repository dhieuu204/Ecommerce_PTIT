import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Field, inputClass, SubmitButton } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { API, ApiError, api, refreshSession } from '@/lib/api';
import { showApiError } from '@/lib/form';
import type { Profile } from '@/lib/types';
import { PROFILE_KEY } from './account-parts';

interface StartForm {
  newEmail: string;
  password: string;
}
interface CodeForm {
  oldCode: string;
  newCode: string;
}

const CODE = /^\d{6}$/;

/**
 * Đổi email đăng nhập (ACC-07): bước 1 nhập email mới (và mật khẩu nếu có), bước 2 nhập hai mã gửi tới email
 * đang dùng và email mới. Đổi xong thì các thiết bị khác bị đăng xuất.
 * `resume`: mở thẳng bước 2 cho yêu cầu đang chờ.
 */
export function EmailChangeDialog({
  open,
  onOpenChange,
  profile,
  resume,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile;
  resume: boolean;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState<'start' | 'confirm'>('start');
  /** Giữ lại để gửi lại mã mà không phải nhập lại */
  const [sent, setSent] = useState<StartForm | null>(null);
  const start = useForm<StartForm>({ defaultValues: { newEmail: '', password: '' } });
  const codes = useForm<CodeForm>({ defaultValues: { oldCode: '', newCode: '' } });

  useEffect(() => {
    if (!open) return;
    setStep(resume && profile.pendingEmail ? 'confirm' : 'start');
    setSent(null);
    start.reset({ newEmail: '', password: '' });
    codes.reset({ oldCode: '', newCode: '' });
  }, [open]);

  const setProfile = (p: Profile) => qc.setQueryData([...PROFILE_KEY, p.id], p);

  const send = async (v: StartForm) => {
    const p = await api<Profile>(`${API.user}/me/email`, {
      method: 'POST',
      body: {
        newEmail: v.newEmail.trim(),
        ...(profile.hasPassword ? { password: v.password } : {}),
      },
    });
    setProfile(p);
    setSent(v);
    return p;
  };

  const onStart = start.handleSubmit(async (v) => {
    try {
      const p = await send(v);
      setStep('confirm');
      toast.success(`Đã gửi mã tới ${profile.email} và ${p.pendingEmail}.`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'WRONG_PASSWORD') {
        start.setError('password', { type: 'server', message: e.message }, { shouldFocus: true });
      } else {
        showApiError(e, start.setError);
      }
    }
  });

  const resend = async () => {
    if (!sent) return;
    try {
      await send(sent);
      toast.success('Đã gửi lại mã tới cả hai email.');
    } catch (e) {
      showApiError(e);
    }
  };

  const onConfirm = codes.handleSubmit(async (v) => {
    try {
      const p = await api<Profile>(`${API.user}/me/email/confirm`, {
        method: 'POST',
        body: { oldCode: v.oldCode.trim(), newCode: v.newCode.trim() },
      });
      setProfile(p);
      // Vé đăng nhập mang email: lấy vé mới để header và các trang hiện email mới
      void refreshSession();
      toast.success('Đã đổi email đăng nhập.', {
        description: 'Các thiết bị khác đã được đăng xuất.',
      });
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NO_PENDING_EMAIL') {
        toast.error(e.message);
        setStep('start');
      } else {
        showApiError(e, codes.setError);
      }
    }
  });

  const cancel = async () => {
    try {
      setProfile(await api<Profile>(`${API.user}/me/email`, { method: 'DELETE' }));
      toast.success('Đã hủy yêu cầu đổi email.');
      onOpenChange(false);
    } catch (e) {
      showApiError(e);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-charcoal">Đổi email đăng nhập</DialogTitle>
          <DialogDescription>
            {step === 'start'
              ? 'Mã xác nhận sẽ gửi tới email đang dùng và email mới.'
              : `Nhập mã gửi tới ${profile.email} và ${profile.pendingEmail ?? 'email mới'}.`}
          </DialogDescription>
        </DialogHeader>

        {step === 'start' ? (
          <form onSubmit={onStart} noValidate className="space-y-4">
            <Field id="newEmail" label="Email mới" error={start.formState.errors.newEmail?.message}>
              <input
                id="newEmail"
                type="email"
                autoComplete="email"
                className={inputClass}
                aria-invalid={!!start.formState.errors.newEmail}
                {...start.register('newEmail', {
                  validate: (x) =>
                    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()) || 'Email không hợp lệ.',
                })}
              />
            </Field>
            {profile.hasPassword && (
              <Field
                id="emailPassword"
                label="Mật khẩu hiện tại"
                error={start.formState.errors.password?.message}
              >
                <input
                  id="emailPassword"
                  type="password"
                  autoComplete="current-password"
                  className={inputClass}
                  aria-invalid={!!start.formState.errors.password}
                  {...start.register('password', {
                    required: 'Vui lòng nhập mật khẩu.',
                  })}
                />
              </Field>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Đóng
              </Button>
              <SubmitButton pending={start.formState.isSubmitting}>Gửi mã</SubmitButton>
            </div>
          </form>
        ) : (
          <form onSubmit={onConfirm} noValidate className="space-y-4">
            <Field
              id="oldCode"
              label={`Mã gửi tới ${profile.email}`}
              error={codes.formState.errors.oldCode?.message}
            >
              <input
                id="oldCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6 chữ số"
                className={inputClass}
                aria-invalid={!!codes.formState.errors.oldCode}
                {...codes.register('oldCode', {
                  validate: (x) => CODE.test(x.trim()) || 'Mã gồm 6 chữ số.',
                })}
              />
            </Field>
            <Field
              id="newCode"
              label={`Mã gửi tới ${profile.pendingEmail ?? 'email mới'}`}
              error={codes.formState.errors.newCode?.message}
            >
              <input
                id="newCode"
                inputMode="numeric"
                maxLength={6}
                placeholder="6 chữ số"
                className={inputClass}
                aria-invalid={!!codes.formState.errors.newCode}
                {...codes.register('newCode', {
                  validate: (x) => CODE.test(x.trim()) || 'Mã gồm 6 chữ số.',
                })}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {/* Còn giữ email và mật khẩu vừa nhập thì gửi lại ngay, không thì quay lại bước 1 */}
              <button
                type="button"
                onClick={() => (sent ? void resend() : setStep('start'))}
                className="font-medium text-navy hover:underline"
              >
                Gửi lại mã
              </button>
              <button
                type="button"
                onClick={() => void cancel()}
                className="text-ink/55 hover:text-red-600"
              >
                Hủy yêu cầu đổi email
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Đóng
              </Button>
              <SubmitButton pending={codes.formState.isSubmitting}>Xác nhận đổi email</SubmitButton>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
