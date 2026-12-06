import { IconAlertCircle, IconLock, IconShieldExclamation } from '@tabler/icons-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/brand-logo';
import {
  EMAIL_PATTERN,
  Field,
  PasswordInput,
  pillInputClass,
  SubmitButton,
} from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { login, logout, useSession } from '@/lib/auth';
import { showApiError } from '@/lib/form';
import { AuthCard, mmss, Notice, safeReturnTo, useCountdown } from '@/pages/auth/auth-parts';
import { ForgotPasswordPage } from '@/pages/auth/forgot-password';

const LOGIN = '/quan-tri/dang-nhap';

/** Khung trang đăng nhập khu quản trị: nền màu than như header Quản trị, không có header/footer khu mua hàng */
function AdminAuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-charcoal px-4 pt-12 pb-8 md:pt-20">
      <div className="flex items-center gap-2 text-sm font-medium text-white">
        <BrandLogo tone="inverse" />
        <span className="text-white/40">|</span>
        Quản trị
      </div>
      <div className="w-full [&>div]:px-0">{children}</div>
    </div>
  );
}

/** Chỉ nhận đường dẫn trong khu quản trị; còn lại về trang tổng quan */
function adminReturnTo(value: string | null): string {
  const to = safeReturnTo(value);
  return to.startsWith('/quan-tri') && !to.startsWith(LOGIN) ? to : '/quan-tri';
}

interface LoginForm {
  email: string;
  password: string;
}

/**
 * Đăng nhập khu quản trị (tài liệu 28): tài khoản nhân viên riêng, chỉ email + mật khẩu (không Google, không đăng ký).
 * Server từ chối tài khoản khách (NOT_STAFF); trang đăng nhập khách từ chối tài khoản quản trị.
 */
export function AdminLoginPage() {
  const [params] = useSearchParams();
  const session = useSession();
  const navigate = useNavigate();
  const returnTo = adminReturnTo(params.get('returnTo'));
  const [problem, setProblem] = useState<{ locked: boolean; message: string } | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const lockLeft = useCountdown(lockedUntil);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    mode: 'onTouched',
    defaultValues: { email: params.get('email') ?? '', password: '' },
  });

  const user = session.status === 'user' ? session.user : null;
  if (user && user.permissions.length > 0 && !isSubmitting) {
    return <Navigate to={returnTo} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await login(values.email.trim(), values.password, 'admin');
      toast.success('Đăng nhập thành công.');
      navigate(returnTo, { replace: true });
    } catch (e) {
      if (!(e instanceof ApiError)) return void showApiError(e);
      if (e.code === 'LOGIN_LOCKED') {
        setLockedUntil(Date.now() + (Number(e.details.retryAfterSeconds) || 15 * 60) * 1000);
      } else if (e.code === 'ACCOUNT_LOCKED' || e.code === 'NOT_STAFF') {
        setProblem({ locked: true, message: e.message });
      } else if (!showApiError(e, setError)) {
        setProblem({ locked: false, message: e.message });
      }
    }
  });

  return (
    <AdminAuthShell>
      <AuthCard title="Đăng nhập quản trị">
        {user ? (
          // Đang đăng nhập tài khoản khách trong trình duyệt này: phải đăng xuất trước
          <Notice tone="warning" icon={<IconShieldExclamation />}>
            <p>
              Bạn đang đăng nhập bằng tài khoản khách <strong>{user.email}</strong>. Đăng xuất để
              đăng nhập tài khoản quản trị.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => void logout()}
              className="rounded-lg bg-navy text-white hover:bg-navy-800"
            >
              Đăng xuất
            </Button>
          </Notice>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            {lockLeft > 0 && (
              <Notice tone="warning" icon={<IconLock />}>
                Bạn đã nhập sai mật khẩu quá nhiều lần. Thử lại sau{' '}
                <strong className="tabular-nums">{mmss(lockLeft)}</strong>.
              </Notice>
            )}
            {problem && (
              <Notice
                tone="danger"
                icon={problem.locked ? <IconShieldExclamation /> : <IconAlertCircle />}
              >
                {problem.message}
              </Notice>
            )}
            <Field id="email" label="Email" error={errors.email?.message}>
              <input
                id="email"
                type="email"
                autoComplete="username"
                className={pillInputClass}
                aria-invalid={!!errors.email}
                {...register('email', {
                  required: 'Vui lòng nhập email.',
                  pattern: { value: EMAIL_PATTERN, message: 'Email không hợp lệ.' },
                })}
              />
            </Field>
            <Field id="password" label="Mật khẩu" error={errors.password?.message}>
              <PasswordInput
                id="password"
                pill
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                {...register('password', { required: 'Vui lòng nhập mật khẩu.' })}
              />
            </Field>
            <div className="-mt-1">
              <Link
                to="/quan-tri/quen-mat-khau"
                className="text-sm font-medium text-navy hover:text-navy-900"
              >
                Quên mật khẩu hoặc đặt mật khẩu lần đầu?
              </Link>
            </div>
            <SubmitButton pill pending={isSubmitting} disabled={lockLeft > 0}>
              {lockLeft > 0 ? `Thử lại sau ${mmss(lockLeft)}` : 'Đăng nhập'}
            </SubmitButton>
          </form>
        )}
      </AuthCard>
    </AdminAuthShell>
  );
}

/** Quên mật khẩu / đặt mật khẩu lần đầu cho nhân viên mới (thư mời dẫn tới đây); xong thì về đăng nhập quản trị */
export function AdminForgotPasswordPage() {
  return (
    <AdminAuthShell>
      <ForgotPasswordPage loginTo={LOGIN} />
    </AdminAuthShell>
  );
}
