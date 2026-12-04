import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field, notify, notifyError, Screen, T } from '@/components/ui';
import { CodeTimers, rememberCodeSent, useCodeClock } from '@/features/account/code-timer';
import {
  apiFieldErrors,
  checkNewPassword,
  EMAIL_PATTERN,
  maskEmail,
} from '@/features/account/form';
import { API, api, ApiError } from '@/lib/api';
import { colors, radius } from '@/theme';

/**
 * Quên mật khẩu (ACC-03). Bước 1: nhập email → POST /auth/forgot-password (luôn 202).
 * Bước 2: mã 6 số + mật khẩu mới → POST /auth/reset-password; xong thì đăng xuất mọi nơi, về đăng nhập.
 */
export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState<string | null>(null);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Quên mật khẩu' }} />
      <T center muted>
        {email ? 'Bước 2/2: Mã và mật khẩu mới' : 'Bước 1/2: Nhập email'}
      </T>
      {email ? (
        <ResetStep key={email} email={email} onBack={() => setEmail(null)} />
      ) : (
        <EmailStep defaultEmail={params.email ?? ''} onSent={setEmail} />
      )}
      <Button
        title="Nhớ ra rồi? Quay lại đăng nhập"
        variant="ghost"
        small
        onPress={() => router.replace('/login')}
      />
    </Screen>
  );
}

function EmailStep({
  defaultEmail,
  onSent,
}: {
  defaultEmail: string;
  onSent: (email: string) => void;
}) {
  const [email, setEmail] = useState(defaultEmail);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    const m = email.trim().toLowerCase();
    if (!m) return setError('Vui lòng nhập email.');
    if (!EMAIL_PATTERN.test(m)) return setError('Email không hợp lệ.');
    setLoading(true);
    try {
      await api(`${API.user}/auth/forgot-password`, { method: 'POST', body: { email: m } });
      rememberCodeSent('reset', m);
      onSent(m);
    } catch (e) {
      setError(apiFieldErrors(e).email ?? apiFieldErrors(e).form);
    } finally {
      setLoading(false);
    }
  };
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}>
      <T muted>Nhập email của tài khoản. Chúng tôi gửi một mã 6 số để bạn đặt mật khẩu mới.</T>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        error={error}
      />
      <Button title="Gửi mã" loading={loading} onPress={submit} />
    </View>
  );
}

function ResetStep({ email, onBack }: { email: string; onBack: () => void }) {
  const { sentAt, markSent } = useCodeClock('reset', email);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!/^\d{6}$/.test(code)) e.code = 'Vui lòng nhập đủ 6 chữ số trong email.';
    const p = checkNewPassword(pw);
    if (p) e.newPassword = p;
    if (confirmPw !== pw) e.confirm = 'Hai mật khẩu chưa khớp.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      await api(`${API.user}/auth/reset-password`, {
        method: 'POST',
        body: { email, code, newPassword: pw },
      });
      notify('Đã đặt mật khẩu mới. Bạn đăng nhập lại bằng mật khẩu mới nhé.');
      router.replace('/login');
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'CODE_INVALID' || err.code === 'CODE_EXPIRED')) {
        setErrors({ code: err.message });
        setCode('');
      } else setErrors(apiFieldErrors(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}>
      <T>
        Mã đã gửi tới <T bold>{maskEmail(email)}</T>
      </T>
      <Field
        label="Mã 6 số"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        maxLength={6}
        error={errors.code}
      />
      <Field
        label="Mật khẩu mới"
        value={pw}
        onChangeText={setPw}
        secureTextEntry
        placeholder="Từ 8 ký tự"
        error={errors.newPassword}
      />
      <Field
        label="Nhập lại mật khẩu mới"
        value={confirmPw}
        onChangeText={setConfirmPw}
        secureTextEntry
        error={errors.confirm}
      />
      {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      <Button title="Đặt mật khẩu mới" loading={loading} onPress={submit} />
      <CodeTimers
        sentAt={sentAt}
        onResend={async () => {
          try {
            await api(`${API.user}/auth/forgot-password`, { method: 'POST', body: { email } });
            markSent();
            setCode('');
            notify('Đã gửi mã mới. Mã cũ không còn dùng được.');
          } catch (e) {
            notifyError(e);
          }
        }}
      />
      <Button title="Đổi email" variant="ghost" small onPress={onBack} />
    </View>
  );
}
