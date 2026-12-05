import { openSiteLink } from '@/lib/site-link';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Field, Ionicons, notify, Screen, T } from '@/components/ui';
import { rememberCodeSent } from '@/features/account/code-timer';
import { apiFieldErrors, checkNewPassword, EMAIL_PATTERN } from '@/features/account/form';
import { API, api, ApiError } from '@/lib/api';
import { colors, radius } from '@/theme';

/** Đăng ký bằng email (ACC-01): họ tên, email, mật khẩu; xong sang màn nhập mã 6 số. */
export default function RegisterScreen() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const goVerify = (mail: string, mailFailed: boolean) =>
    router.replace({
      pathname: '/verify-email',
      params: { email: mail, mailFailed: mailFailed ? '1' : '' },
    });

  const submit = async () => {
    const e: Record<string, string> = {};
    const mail = email.trim().toLowerCase();
    if (!fullName.trim()) e.fullName = 'Vui lòng nhập họ tên.';
    else if (fullName.trim().length > 100) e.fullName = 'Họ tên tối đa 100 ký tự.';
    if (!mail) e.email = 'Vui lòng nhập email.';
    else if (!EMAIL_PATTERN.test(mail)) e.email = 'Email không hợp lệ.';
    const pw = checkNewPassword(password);
    if (pw) e.password = pw;
    if (!confirmPw) e.confirm = 'Vui lòng nhập lại mật khẩu.';
    else if (confirmPw !== password) e.confirm = 'Hai mật khẩu chưa khớp.';
    if (!agree) e.agree = 'Bạn cần đồng ý với điều khoản để đăng ký.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      await api(`${API.user}/auth/register`, {
        method: 'POST',
        body: { fullName: fullName.trim(), email: mail, password },
      });
      rememberCodeSent('verify', mail);
      notify('Đã tạo tài khoản. Mã xác minh đã gửi tới email của bạn.');
      goVerify(mail, false);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') setErrors({ email: err.message });
      else if (err instanceof ApiError && err.code === 'MAIL_SEND_FAILED') {
        // Tài khoản đã tạo, chỉ chưa gửi được thư: sang màn nhập mã để bấm gửi lại
        rememberCodeSent('verify', mail);
        goVerify(mail, true);
      } else setErrors(apiFieldErrors(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Đăng ký' }} />
      <View style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}>
        <Field
          label="Họ tên"
          value={fullName}
          onChangeText={setFullName}
          placeholder="Ví dụ: Nguyễn Văn An"
          autoComplete="name"
          error={errors.fullName}
        />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="Ví dụ: ban@gmail.com"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          error={errors.email}
        />
        <Field
          label="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          placeholder="Từ 8 ký tự"
          secureTextEntry
          autoComplete="new-password"
          error={errors.password}
        />
        <Field
          label="Nhập lại mật khẩu"
          value={confirmPw}
          onChangeText={setConfirmPw}
          placeholder="Nhập lại mật khẩu"
          secureTextEntry
          error={errors.confirm}
        />
        <Pressable
          onPress={() => setAgree(!agree)}
          style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}
        >
          <Ionicons
            name={agree ? 'checkbox' : 'square-outline'}
            size={22}
            color={agree ? colors.primary : colors.muted}
          />
          <T style={{ flex: 1 }}>
            Tôi đồng ý với{' '}
            <T
              bold
              color={colors.primary}
              onPress={() => openSiteLink('/trang/dieu-khoan-su-dung')}
            >
              Điều khoản sử dụng
            </T>{' '}
            và{' '}
            <T
              bold
              color={colors.primary}
              onPress={() => openSiteLink('/trang/chinh-sach-bao-mat')}
            >
              Chính sách bảo mật
            </T>{' '}
            của sàn.
          </T>
        </Pressable>
        {errors.agree ? (
          <T variant="caption" color={colors.danger}>
            {errors.agree}
          </T>
        ) : null}
        {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
        <Button
          title={loading ? 'Đang tạo tài khoản…' : 'Đăng ký'}
          loading={loading}
          onPress={submit}
        />
        <T variant="caption" center>
          Số điện thoại, ngày sinh bạn điền sau ở mục Hồ sơ của tôi.
        </T>
        <Button
          title="Đã có tài khoản? Đăng nhập"
          variant="ghost"
          small
          onPress={() => router.replace('/login')}
        />
      </View>
    </Screen>
  );
}
