import {
  IconCalendar,
  IconCamera,
  IconLoader2,
  IconMail,
  IconRosetteDiscountCheck,
} from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Field, inputClass, PHONE_PATTERN, SubmitButton } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/user-avatar';
import { API, ApiError, api, refreshSession } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { LIMITS } from '@/lib/limits';
import { IMAGE_TYPES } from '@/lib/product-limits';
import { formatDate } from '@/lib/format';
import type { Profile } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AccountCard, PROFILE_KEY, useProfile } from './account-parts';
import { EmailChangeDialog } from './email-change';
import { EmailSettingsCard } from './email-settings';
import { useTitle } from '@/hooks/use-site';

interface ProfileForm {
  fullName: string;
  phone: string;
  birthday: string;
  gender: '' | 'MALE' | 'FEMALE' | 'OTHER';
}

const toForm = (p: Profile): ProfileForm => ({
  fullName: p.fullName,
  phone: p.phone ?? '',
  birthday: p.birthday ?? '',
  gender: p.gender ?? '',
});

const GENDERS = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
] as const;

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (chặn chọn ngày sinh ở tương lai) */
const todayVN = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/**
 * Hồ sơ của tôi (ACC-04, màn hình F): họ tên, SĐT, ngày sinh, giới tính; ảnh đại diện (ACC-06); đổi email
 * đăng nhập có xác minh email cũ và mới (ACC-07).
 */
export function ProfilePage() {
  useTitle('Hồ sơ của tôi');
  const profile = useProfile();
  const queryClient = useQueryClient();
  const [emailDialog, setEmailDialog] = useState<null | 'new' | 'resume'>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileForm>({
    mode: 'onTouched',
    defaultValues: { fullName: '', phone: '', birthday: '', gender: '' },
  });

  useEffect(() => {
    if (profile.data) reset(toForm(profile.data));
  }, [profile.data, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      const saved = await api<Profile>(`${API.user}/me`, {
        method: 'PATCH',
        body: {
          fullName: v.fullName.trim(),
          phone: v.phone.trim() || null,
          birthday: v.birthday || null,
          gender: v.gender || null,
        },
      });
      queryClient.setQueryData([...PROFILE_KEY, saved.id], saved);
      reset(toForm(saved));
      toast.success('Đã lưu hồ sơ.');
      // Vé đăng nhập mang họ tên: lấy vé mới để header hiện tên mới
      if (saved.fullName !== profile.data?.fullName) void refreshSession();
    } catch (e) {
      showApiError(e, setError);
    }
  });

  if (profile.isPending) return <ProfileSkeleton />;
  if (profile.isError || !profile.data) {
    return (
      <AccountCard title="Hồ sơ của tôi">
        <div className="py-10 text-center text-sm text-muted-foreground">
          <p>{profile.error?.message ?? 'Chưa tải được hồ sơ.'}</p>
          <Button variant="outline" className="mt-4" onClick={() => profile.refetch()}>
            Thử lại
          </Button>
        </div>
      </AccountCard>
    );
  }
  const p = profile.data;

  return (
    <div className="space-y-4">
      <AccountCard title="Hồ sơ của tôi">
        <div className="grid gap-8 lg:grid-cols-[1fr_240px]">
          <form onSubmit={onSubmit} noValidate className="order-2 space-y-5 lg:order-1">
            <Field id="fullName" label="Họ tên" error={errors.fullName?.message}>
              <input
                id="fullName"
                autoComplete="name"
                className={inputClass}
                aria-invalid={!!errors.fullName}
                {...register('fullName', {
                  validate: (x) => !!x.trim() || 'Vui lòng nhập họ tên.',
                  maxLength: { value: 100, message: 'Họ tên tối đa 100 ký tự.' },
                })}
              />
            </Field>
            <Field
              id="email"
              label="Email"
              hint="Email dùng để đăng nhập."
              aside={
                <button
                  type="button"
                  onClick={() => setEmailDialog('new')}
                  className="text-sm font-medium text-navy hover:underline"
                >
                  Đổi email
                </button>
              }
            >
              <div className="relative">
                <input
                  id="email"
                  value={p.email}
                  readOnly
                  disabled
                  className={cn(inputClass, 'pr-32')}
                />
                {p.status === 'ACTIVE' && (
                  <span className="absolute top-1/2 right-3 inline-flex -translate-y-1/2 items-center gap-1 text-xs font-medium text-emerald-700">
                    <IconRosetteDiscountCheck className="size-3.5" /> Đã xác minh
                  </span>
                )}
              </div>
              {p.pendingEmail && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-champagne-50 px-3 py-2 text-sm text-charcoal">
                  <span className="min-w-0 break-all">
                    Đang chờ xác minh email mới <b className="font-semibold">{p.pendingEmail}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEmailDialog('resume')}
                    className="font-medium text-navy hover:underline"
                  >
                    Nhập mã
                  </button>
                </div>
              )}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="phone" label="Số điện thoại" error={errors.phone?.message}>
                <input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder="Ví dụ: 0912345678"
                  className={inputClass}
                  aria-invalid={!!errors.phone}
                  {...register('phone', {
                    validate: (x) =>
                      !x.trim() ||
                      PHONE_PATTERN.test(x.trim()) ||
                      'Số điện thoại gồm số 0 và 9 chữ số.',
                  })}
                />
              </Field>
              <Field id="birthday" label="Ngày sinh" error={errors.birthday?.message}>
                <input
                  id="birthday"
                  type="date"
                  max={todayVN()}
                  className={inputClass}
                  aria-invalid={!!errors.birthday}
                  {...register('birthday', {
                    validate: (x) => !x || x <= todayVN() || 'Ngày sinh không được ở tương lai.',
                  })}
                />
              </Field>
            </div>
            <Field id="gender" label="Giới tính" error={errors.gender?.message}>
              <Controller
                control={control}
                name="gender"
                render={({ field }) => (
                  <RadioGroup
                    id="gender"
                    value={field.value}
                    onValueChange={field.onChange}
                    className="flex flex-wrap gap-2"
                  >
                    {GENDERS.map((g) => (
                      <label
                        key={g.value}
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm transition',
                          field.value === g.value
                            ? 'border-navy bg-champagne-50 font-medium text-navy'
                            : 'border-input bg-white hover:border-champagne/60',
                        )}
                      >
                        <RadioGroupItem value={g.value} className="border-navy/40 text-navy" />
                        {g.label}
                      </label>
                    ))}
                  </RadioGroup>
                )}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <SubmitButton pending={isSubmitting} disabled={!isDirty}>
                Lưu thay đổi
              </SubmitButton>
              {isDirty && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => reset(toForm(p))}
                  disabled={isSubmitting}
                >
                  Hủy thay đổi
                </Button>
              )}
            </div>
          </form>

          <aside className="order-1 flex items-center gap-4 rounded-xl bg-page p-4 lg:order-2 lg:flex-col lg:gap-3 lg:self-start lg:px-5 lg:py-6 lg:text-center">
            <AvatarControl profile={p} />
            <div className="min-w-0 space-y-2 lg:space-y-3">
              <div>
                <div className="font-semibold break-words text-charcoal">{p.fullName}</div>
                <div className="mt-0.5 text-xs break-all text-muted-foreground">{p.email}</div>
              </div>
              <div className="flex flex-wrap gap-1.5 lg:justify-center">
                <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs text-ink ring-1 ring-border">
                  <IconMail className="size-3" />{' '}
                  {p.hasPassword ? 'Email + mật khẩu' : 'Chưa đặt mật khẩu'}
                </span>
                {p.hasGoogle && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs text-ink ring-1 ring-border">
                    <IconRosetteDiscountCheck className="size-3 text-emerald-600" /> Đã liên kết
                    Google
                  </span>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <IconCalendar className="size-3.5" /> Thành viên từ {formatDate(p.createdAt)}
              </div>
            </div>
          </aside>
        </div>
        <EmailChangeDialog
          open={emailDialog !== null}
          onOpenChange={(o) => !o && setEmailDialog(null)}
          profile={p}
          resume={emailDialog === 'resume'}
        />
      </AccountCard>
      <EmailSettingsCard permissions={p.permissions} />
    </div>
  );
}

/**
 * Ảnh đại diện (ACC-06): bấm ảnh để chọn ảnh mới (JPG/PNG/WebP), tải lên kho ảnh của sàn rồi lưu vào hồ sơ;
 * lấy vé mới để header hiện ảnh. Ảnh hiện cả ở đánh giá và chat.
 */
function AvatarControl({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // Cùng giới hạn với logo shop (LOGO_MAX_MB của marketplace-service)
  const maxMb = LIMITS.shopLogoMaxMb;

  const saveUrl = async (avatarUrl: string | null) => {
    const saved = await api<Profile>(`${API.user}/me`, { method: 'PATCH', body: { avatarUrl } });
    qc.setQueryData([...PROFILE_KEY, saved.id], saved);
    void refreshSession();
  };
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Chưa lưu được ảnh, bạn thử lại.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const upload = (file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) return toast.error('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    if (file.size > maxMb * 1024 * 1024) return toast.error(`Ảnh tối đa ${maxMb} MB.`);
    const form = new FormData();
    form.append('file', file);
    void run(async () => {
      const { url } = await api<{ url: string }>(`${API.market}/uploads/avatar`, {
        method: 'POST',
        formData: form,
      });
      await saveUrl(url);
    }, 'Đã đổi ảnh đại diện.');
  };

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label="Đổi ảnh đại diện"
        className="group relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2"
      >
        <UserAvatar
          name={profile.fullName}
          src={profile.avatarUrl}
          className="size-16 text-xl ring-4 lg:size-24 lg:text-3xl"
        />
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-charcoal/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          <IconCamera className="size-6" />
        </span>
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/70">
            <IconLoader2 className="size-6 animate-spin text-navy" />
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
        }}
      />
      <span className="flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="font-medium text-navy hover:underline"
        >
          {profile.avatarUrl ? 'Đổi ảnh' : 'Thêm ảnh'}
        </button>
        {profile.avatarUrl && (
          <button
            type="button"
            onClick={() => void run(() => saveUrl(null), 'Đã gỡ ảnh đại diện.')}
            disabled={busy}
            className="text-ink/55 hover:text-red-600"
          >
            Gỡ ảnh
          </button>
        )}
      </span>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)] p-6">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-2 h-4 w-64" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_240px]">
        <div className="space-y-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    </div>
  );
}
