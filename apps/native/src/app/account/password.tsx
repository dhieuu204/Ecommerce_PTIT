import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { RequireAuth } from '@/components/guards';
import { Button, Field, Loading, notify, Screen, Section, T } from '@/components/ui';
import { apiFieldErrors, checkNewPassword } from '@/features/account/form';
import { PROFILE_KEY, useProfile } from '@/features/account/profile';
import { API, api, ApiError } from '@/lib/api';
import { colors } from '@/theme';

/**
 * Đổi mật khẩu (ACC-04). Tài khoản chỉ đăng nhập bằng Google (hasPassword = false): ẩn ô mật khẩu hiện tại,
 * đây là lần đặt đầu tiên.
 */
export default function PasswordScreen() {
  return (
    <RequireAuth>
      <PasswordForm />
    </RequireAuth>
  );
}

function PasswordForm() {
  const profile = useProfile();
  const qc = useQueryClient();
  const hasPassword = profile.data?.hasPassword ?? true;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const title = hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu';

  const submit = async () => {
    const e: Record<string, string> = {};
    if (hasPassword && !current) e.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
    const n = checkNewPassword(next);
    if (n) e.newPassword = n;
    else if (hasPassword && next === current)
      e.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    if (confirmPw !== next) e.confirm = 'Hai mật khẩu chưa khớp.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await api(`${API.user}/me/password`, {
        method: 'POST',
        body: { ...(hasPassword ? { currentPassword: current } : {}), newPassword: next },
      });
      setCurrent('');
      setNext('');
      setConfirmPw('');
      void qc.invalidateQueries({ queryKey: PROFILE_KEY });
      notify(
        hasPassword
          ? 'Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.'
          : 'Đã đặt mật khẩu. Từ giờ bạn đăng nhập được bằng email và mật khẩu.',
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD')
        setErrors({ currentPassword: err.message });
      else setErrors(apiFieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  if (profile.isPending) return <Loading />;
  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Section>
        {!hasPassword ? (
          <T color={colors.info}>
            Tài khoản của bạn đăng nhập bằng Google và chưa có mật khẩu. Đặt mật khẩu để đăng nhập
            được cả bằng email.
          </T>
        ) : (
          <Field
            label="Mật khẩu hiện tại"
            value={current}
            onChangeText={setCurrent}
            secureTextEntry
            placeholder="Nhập mật khẩu hiện tại"
            error={errors.currentPassword}
          />
        )}
        <Field
          label="Mật khẩu mới"
          value={next}
          onChangeText={setNext}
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
        <Button title={title} loading={saving} onPress={submit} />
      </Section>
    </Screen>
  );
}
