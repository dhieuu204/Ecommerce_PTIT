import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  Chip,
  Field,
  InfoRow,
  notify,
  QueryView,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { apiFieldErrors, PHONE_PATTERN } from '@/features/account/form';
import { PROFILE_KEY, useProfile } from '@/features/account/profile';
import { API, api, refreshSession } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { Profile } from '@/lib/types';
import { colors } from '@/theme';

const GENDERS = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
] as const;

/** Ngày hôm nay theo giờ Việt Nam: YYYY-MM-DD */
const todayVN = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** Hồ sơ của tôi (ACC-04): họ tên, SĐT, ngày sinh, giới tính. Email không đổi được. */
export default function ProfileScreen() {
  const profile = useProfile();
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Hồ sơ của tôi' }} />
      <QueryView query={profile}>{(p) => <ProfileForm key={JSON.stringify(p)} p={p} />}</QueryView>
    </RequireAuth>
  );
}

function ProfileForm({ p }: { p: Profile }) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(p.fullName);
  const [phone, setPhone] = useState(p.phone ?? '');
  const [birthday, setBirthday] = useState(p.birthday ?? '');
  const [gender, setGender] = useState<string>(p.gender ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => setErrors({}), [p]);

  const dirty =
    fullName !== p.fullName ||
    phone !== (p.phone ?? '') ||
    birthday !== (p.birthday ?? '') ||
    gender !== (p.gender ?? '');

  const save = async () => {
    const e: Record<string, string> = {};
    if (!fullName.trim()) e.fullName = 'Vui lòng nhập họ tên.';
    else if (fullName.trim().length > 100) e.fullName = 'Họ tên tối đa 100 ký tự.';
    if (phone.trim() && !PHONE_PATTERN.test(phone.trim()))
      e.phone = 'Số điện thoại gồm số 0 và 9 chữ số.';
    if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday))
      e.birthday = 'Nhập theo dạng YYYY-MM-DD, ví dụ 2000-05-20.';
    else if (birthday && birthday > todayVN()) e.birthday = 'Ngày sinh không được ở tương lai.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const saved = await api<Profile>(`${API.user}/me`, {
        method: 'PATCH',
        body: {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          birthday: birthday || null,
          gender: gender || null,
        },
      });
      qc.setQueryData([...PROFILE_KEY, saved.id], saved);
      notify('Đã lưu hồ sơ.');
      // Vé đăng nhập mang họ tên: lấy vé mới để tab Tôi hiện tên mới
      if (saved.fullName !== p.fullName) void refreshSession();
    } catch (err) {
      setErrors(apiFieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Section>
        <Field label="Họ tên" value={fullName} onChangeText={setFullName} error={errors.fullName} />
        <Field
          label="Email"
          value={p.email}
          editable={false}
          hint="Email dùng để đăng nhập, không đổi được."
        />
        <Field
          label="Số điện thoại"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="Ví dụ: 0912345678"
          error={errors.phone}
        />
        <Field
          label="Ngày sinh"
          value={birthday}
          onChangeText={setBirthday}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
          error={errors.birthday}
        />
        <View style={{ gap: 4 }}>
          <T variant="label">Giới tính</T>
          <Row>
            {GENDERS.map((g) => (
              <Chip
                key={g.value}
                label={g.label}
                active={gender === g.value}
                onPress={() => setGender(gender === g.value ? '' : g.value)}
              />
            ))}
          </Row>
        </View>
        {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
        <Button title="Lưu thay đổi" loading={saving} disabled={!dirty} onPress={save} />
      </Section>
      <Section title="Tài khoản">
        <InfoRow
          label="Đăng nhập bằng"
          value={p.hasPassword ? 'Email + mật khẩu' : 'Chưa đặt mật khẩu'}
        />
        {p.hasGoogle ? (
          <Row between>
            <T muted>Liên kết</T>
            <Badge label="Google" tone="info" />
          </Row>
        ) : null}
        <InfoRow label="Ngày tham gia" value={formatDate(p.createdAt)} />
      </Section>
    </Screen>
  );
}
