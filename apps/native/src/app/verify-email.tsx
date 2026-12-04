import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field, notify, notifyError, Screen, T } from '@/components/ui';
import { CodeTimers, useCodeClock } from '@/features/account/code-timer';
import { EMAIL_PATTERN, maskEmail } from '@/features/account/form';
import { API, api, ApiError } from '@/lib/api';
import { verifyEmail } from '@/lib/auth';
import { LIMITS } from '@/lib/limits';
import { colors, radius } from '@/theme';

/** Xác minh email bằng mã 6 số (ACC-01). Đúng mã thì tài khoản được kích hoạt và đăng nhập luôn. */
export default function VerifyEmailScreen() {
  const params = useLocalSearchParams<{ email?: string; mailFailed?: string }>();
  const [email, setEmail] = useState((params.email ?? '').trim().toLowerCase());
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Xác minh email' }} />
      {email ? (
        <VerifyForm key={email} email={email} mailFailed={params.mailFailed === '1'} />
      ) : (
        <AskEmail onEmail={setEmail} />
      )}
    </Screen>
  );
}

function VerifyForm({ email, mailFailed }: { email: string; mailFailed: boolean }) {
  const { sentAt, markSent } = useCodeClock('verify', email);
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resent, setResent] = useState(false);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) {
      setError({ code: 'LOCAL', message: 'Vui lòng nhập đủ 6 chữ số.' });
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await verifyEmail(email, value);
      notify('Xác minh thành công. Chào mừng bạn!');
      router.dismissAll();
      router.replace('/');
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && (e.code === 'CODE_INVALID' || e.code === 'CODE_EXPIRED')) {
        setError({ code: e.code, message: e.message });
        setCode('');
      } else if (e instanceof ApiError && e.fields.code) {
        setError({ code: 'LOCAL', message: e.fields.code });
      } else notifyError(e);
    }
  };

  const resend = async () => {
    try {
      await api(`${API.user}/auth/resend-verification`, { method: 'POST', body: { email } });
      markSent();
      setResent(true);
      setError(null);
      setCode('');
      notify('Đã gửi mã mới. Bạn kiểm tra hộp thư (cả mục Thư rác) nhé.');
    } catch (e) {
      notifyError(e);
    }
  };

  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}>
      <T center>
        Nhập mã 6 số đã gửi tới <T bold>{maskEmail(email)}</T>
      </T>
      {mailFailed && !resent ? (
        <T color={colors.warning}>
          Tài khoản đã được tạo nhưng chưa gửi được email. Bạn bấm "Gửi lại mã" sau ít phút.
        </T>
      ) : null}
      {resent && !error ? (
        <T color={colors.success}>Mã mới đã được gửi. Mã cũ không còn dùng được.</T>
      ) : null}
      <Field
        value={code}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          if (error?.code === 'LOCAL') setError(null);
          if (digits.length === 6) void submit(digits);
        }}
        keyboardType="number-pad"
        maxLength={6}
        placeholder="______"
        autoFocus
        editable={!submitting}
        error={error?.message}
      />
      <Button
        title={submitting ? 'Đang xác minh…' : 'Xác minh'}
        loading={submitting}
        onPress={() => void submit()}
      />
      <CodeTimers sentAt={sentAt} onResend={resend} />
      <T variant="caption" center>
        Mã có hiệu lực {LIMITS.codeTtlMinutes} phút, nhập sai tối đa 5 lần.
      </T>
      <Button
        title="Đăng ký bằng email khác"
        variant="ghost"
        small
        onPress={() => router.replace('/register')}
      />
    </View>
  );
}

/** Mở màn hình mà không có email: hỏi email trước */
function AskEmail({ onEmail }: { onEmail: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.sm, padding: 16, gap: 12 }}>
      <T muted>Nhập email bạn đã dùng để đăng ký.</T>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="Nhập email đã đăng ký"
        error={error}
      />
      <Button
        title="Tiếp tục"
        onPress={() => {
          const m = email.trim().toLowerCase();
          if (!m) return setError('Vui lòng nhập email.');
          if (!EMAIL_PATTERN.test(m)) return setError('Email không hợp lệ.');
          onEmail(m);
        }}
      />
    </View>
  );
}
