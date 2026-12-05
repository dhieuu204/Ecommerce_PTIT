/**
 * Đổi email đăng nhập (ACC-07), giống apps/web/src/pages/account/email-change.tsx: bước 1 nhập email mới (và mật
 * khẩu nếu tài khoản có mật khẩu), bước 2 nhập hai mã gửi tới email đang dùng và email mới. Đổi xong thì máy chủ
 * đăng xuất các thiết bị khác; app lấy vé mới để mọi màn hình hiện email mới.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Field, notify, notifyError, Sheet, T } from '@/components/ui';
import { API, ApiError, api, refreshSession } from '@/lib/api';
import type { Profile } from '@/lib/types';
import { colors, space } from '@/theme';
import { apiFieldErrors, EMAIL_PATTERN } from './form';
import { PROFILE_KEY } from './profile';

const CODE = /^\d{6}$/;

export function EmailChangeSheet({
  visible,
  onClose,
  profile,
  resume,
}: {
  visible: boolean;
  onClose: () => void;
  profile: Profile;
  /** Mở thẳng bước 2 cho yêu cầu đang chờ */
  resume: boolean;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState<'start' | 'confirm'>('start');
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [oldCode, setOldCode] = useState('');
  const [newCode, setNewCode] = useState('');
  /** Email và mật khẩu đã gửi thành công: giữ trong bộ nhớ để "Gửi lại mã" khỏi nhập lại; đóng bảng là xóa */
  const [sent, setSent] = useState<{ newEmail: string; password: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // Mở hay đóng đều xóa form: mở là form mới, đóng thì không giữ mật khẩu đã nhập trong bộ nhớ
  useEffect(() => {
    setStep(visible && resume && profile.pendingEmail ? 'confirm' : 'start');
    setNewEmail('');
    setPassword('');
    setOldCode('');
    setNewCode('');
    setSent(null);
    setErrors({});
  }, [visible]);

  const setProfile = (p: Profile) => qc.setQueryData([...PROFILE_KEY, p.id], p);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const send = async (v: { newEmail: string; password: string }) => {
    const p = await api<Profile>(`${API.user}/me/email`, {
      method: 'POST',
      body: { newEmail: v.newEmail, ...(profile.hasPassword ? { password: v.password } : {}) },
    });
    setProfile(p);
    setSent(v);
    return p;
  };

  const start = () =>
    run(async () => {
      const v = { newEmail: newEmail.trim(), password };
      const e: Record<string, string> = {};
      if (!EMAIL_PATTERN.test(v.newEmail)) e.newEmail = 'Email không hợp lệ.';
      if (profile.hasPassword && !v.password) e.password = 'Vui lòng nhập mật khẩu.';
      setErrors(e);
      if (Object.keys(e).length) return;
      try {
        const p = await send(v);
        setStep('confirm');
        notify(`Đã gửi mã tới ${profile.email} và ${p.pendingEmail ?? v.newEmail}.`);
      } catch (err) {
        setErrors(
          err instanceof ApiError && err.code === 'WRONG_PASSWORD'
            ? { password: err.message }
            : apiFieldErrors(err),
        );
      }
    });

  const resend = () =>
    run(async () => {
      if (!sent) return setStep('start');
      try {
        await send(sent);
        notify('Đã gửi lại mã tới cả hai email.');
      } catch (err) {
        notifyError(err);
      }
    });

  const confirmCodes = () =>
    run(async () => {
      const e: Record<string, string> = {};
      if (!CODE.test(oldCode.trim())) e.oldCode = 'Mã gồm 6 chữ số.';
      if (!CODE.test(newCode.trim())) e.newCode = 'Mã gồm 6 chữ số.';
      setErrors(e);
      if (Object.keys(e).length) return;
      try {
        const p = await api<Profile>(`${API.user}/me/email/confirm`, {
          method: 'POST',
          body: { oldCode: oldCode.trim(), newCode: newCode.trim() },
        });
        setProfile(p);
        // Vé đăng nhập mang email: lấy vé mới để các màn hình hiện email mới
        void refreshSession();
        notify('Đã đổi email đăng nhập. Các thiết bị khác đã được đăng xuất.');
        onClose();
      } catch (err) {
        if (err instanceof ApiError && err.code === 'NO_PENDING_EMAIL') {
          notify(err.message);
          setStep('start');
        } else {
          setErrors(apiFieldErrors(err));
        }
      }
    });

  const cancel = () =>
    run(async () => {
      try {
        setProfile(await api<Profile>(`${API.user}/me/email`, { method: 'DELETE' }));
        notify('Đã hủy yêu cầu đổi email.');
        onClose();
      } catch (err) {
        notifyError(err);
      }
    });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Đổi email đăng nhập"
      footer={
        step === 'start' ? (
          <Button title="Gửi mã" loading={busy} onPress={() => void start()} />
        ) : (
          <Button title="Xác nhận đổi email" loading={busy} onPress={() => void confirmCodes()} />
        )
      }
    >
      <View style={{ gap: space.md }}>
        <T variant="caption">
          {step === 'start'
            ? 'Mã xác nhận sẽ gửi tới email đang dùng và email mới.'
            : `Nhập mã gửi tới ${profile.email} và ${profile.pendingEmail ?? 'email mới'}.`}
        </T>
        {step === 'start' ? (
          <>
            <Field
              label="Email mới"
              value={newEmail}
              onChangeText={setNewEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              error={errors.newEmail}
            />
            {profile.hasPassword ? (
              <Field
                label="Mật khẩu hiện tại"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                error={errors.password}
              />
            ) : null}
          </>
        ) : (
          <>
            <Field
              label={`Mã gửi tới ${profile.email}`}
              value={oldCode}
              onChangeText={setOldCode}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={6}
              placeholder="6 chữ số"
              error={errors.oldCode}
            />
            <Field
              label={`Mã gửi tới ${profile.pendingEmail ?? 'email mới'}`}
              value={newCode}
              onChangeText={setNewCode}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="6 chữ số"
              error={errors.newCode}
            />
            <View style={{ flexDirection: 'row', gap: space.lg, flexWrap: 'wrap' }}>
              {/* Còn giữ email và mật khẩu vừa nhập thì gửi lại ngay, không thì quay lại bước 1 */}
              <Pressable onPress={() => void resend()} disabled={busy} hitSlop={6}>
                <T bold color={colors.primary}>
                  Gửi lại mã
                </T>
              </Pressable>
              <Pressable onPress={() => void cancel()} disabled={busy} hitSlop={6}>
                <T muted>Hủy yêu cầu đổi email</T>
              </Pressable>
            </View>
          </>
        )}
        {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      </View>
    </Sheet>
  );
}
