import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, Field, notify, Screen, T } from '@/components/ui';
import { rememberCodeSent } from '@/features/account/code-timer';
import { API, api, ApiError } from '@/lib/api';
import { login } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { colors, radius } from '@/theme';

/** Đăng nhập bằng email và mật khẩu (app không có đăng nhập Google, giống bản Capacitor) */
export default function LoginScreen() {
  // ?email= điền sẵn email (ví dụ quay lại từ màn xác minh email)
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setErrors({});
    setLoading(true);
    try {
      await login(email.trim(), password);
      notify('Đăng nhập thành công');
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'EMAIL_NOT_VERIFIED') {
        // Chưa xác minh: gửi lại mã rồi sang màn nhập mã
        const mail = email.trim().toLowerCase();
        try {
          await api(`${API.user}/auth/resend-verification`, {
            method: 'POST',
            body: { email: mail },
          });
          rememberCodeSent('verify', mail);
        } catch {
          // gửi lại lỗi thì vẫn sang màn nhập mã, ở đó bấm gửi lại được
        }
        router.replace({ pathname: '/verify-email', params: { email: mail } });
        return;
      }
      if (e instanceof ApiError && e.code === 'LOGIN_LOCKED') {
        const minutes = Math.ceil((Number(e.details.retryAfterSeconds) || 15 * 60) / 60);
        setErrors({ form: `Bạn nhập sai quá nhiều lần. Thử lại sau khoảng ${minutes} phút.` });
        return;
      }
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else setErrors({ form: e instanceof Error ? e.message : 'Đăng nhập không thành công.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen>
        <View style={{ alignItems: 'center', paddingVertical: 24, gap: 4 }}>
          <T variant="title" color={colors.primary} style={{ fontSize: 28 }}>
            {BRAND}
          </T>
          <T muted>Đăng nhập để mua sắm, bán hàng và quản trị</T>
        </View>
        <View
          style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}
        >
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="ban@example.com"
            error={errors.email}
          />
          <Field
            label="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            error={errors.password}
            onSubmitEditing={submit}
          />
          {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
          <Button
            title="Đăng nhập"
            onPress={submit}
            loading={loading}
            disabled={!email || !password}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Button
              title="Quên mật khẩu?"
              variant="ghost"
              small
              onPress={() => router.push('/forgot-password')}
            />
            <Button
              title="Đăng ký tài khoản"
              variant="ghost"
              small
              onPress={() => router.push('/register')}
            />
          </View>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
