import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Avatar,
  Badge,
  Button,
  Chip,
  Field,
  InfoRow,
  Ionicons,
  notify,
  QueryView,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { EmailChangeSheet } from '@/features/account/email-change';
import { apiFieldErrors, PHONE_PATTERN } from '@/features/account/form';
import { PROFILE_KEY, useProfile } from '@/features/account/profile';
import { API, api, refreshSession } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';
import { LIMITS } from '@/lib/limits';
import type { Profile } from '@/lib/types';
import { colors, radius, space, whiteAlpha } from '@/theme';

const GENDERS = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
] as const;

const formKey = (p: Profile) => [p.id, p.fullName, p.phone, p.birthday, p.gender].join('|');

/** Ngày hôm nay theo giờ Việt Nam: YYYY-MM-DD */
const todayVN = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * Hồ sơ của tôi (ACC-04): ảnh đại diện (ACC-06), họ tên, SĐT, ngày sinh, giới tính; đổi email đăng nhập (ACC-07)
 * qua bảng trượt, như web.
 */
export default function ProfileScreen() {
  const profile = useProfile();
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Hồ sơ của tôi' }} />
      <QueryView query={profile}>
        {/* Dựng lại form khi các ô đã lưu đổi; đổi ảnh hay email thì giữ nguyên (bảng đổi email không bị đóng) */}
        {(p) => <ProfileForm key={formKey(p)} p={p} />}
      </QueryView>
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
  const [emailSheet, setEmailSheet] = useState<null | 'new' | 'resume'>(null);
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
        <AvatarControl profile={p} />
        <Field label="Họ tên" value={fullName} onChangeText={setFullName} error={errors.fullName} />
        <View style={{ gap: 4 }}>
          <Field label="Email" value={p.email} editable={false} hint="Email dùng để đăng nhập." />
          {p.pendingEmail ? (
            <Row between>
              <T variant="caption" style={{ flex: 1 }}>
                Đang chờ xác nhận: {p.pendingEmail}
              </T>
              <Pressable onPress={() => setEmailSheet('resume')} hitSlop={6}>
                <T variant="caption" bold color={colors.primary}>
                  Nhập mã
                </T>
              </Pressable>
            </Row>
          ) : null}
          <Pressable
            onPress={() => setEmailSheet('new')}
            hitSlop={6}
            style={{ alignSelf: 'flex-start' }}
          >
            <T bold color={colors.primary} style={{ fontSize: 13 }}>
              Đổi email
            </T>
          </Pressable>
        </View>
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
      <EmailChangeSheet
        visible={emailSheet !== null}
        onClose={() => setEmailSheet(null)}
        profile={p}
        resume={emailSheet === 'resume'}
      />
    </Screen>
  );
}

/**
 * Ảnh đại diện (ACC-06): bấm ảnh để chọn ảnh mới (JPG/PNG/WebP), tải lên kho ảnh của sàn rồi lưu vào hồ sơ; lấy vé
 * mới để tab Tôi hiện ảnh. Cùng giới hạn dung lượng với logo shop, như web.
 */
function AvatarControl({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const saveUrl = async (avatarUrl: string | null) => {
    const saved = await api<Profile>(`${API.user}/me`, { method: 'PATCH', body: { avatarUrl } });
    qc.setQueryData([...PROFILE_KEY, saved.id], saved);
    void refreshSession();
  };
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      notify(done);
    } catch (e) {
      notify(uploadError(e, LIMITS.shopLogoMaxMb));
    } finally {
      setBusy(false);
    }
  };
  const change = async () => {
    const [asset] = await pickImages(1);
    if (!asset) return;
    const problem = checkImage(asset, LIMITS.shopLogoMaxMb);
    if (problem) return notify(problem);
    await run(async () => {
      const { url } = await uploadImage<{ url: string }>(`${API.market}/uploads/avatar`, asset);
      await saveUrl(url);
    }, 'Đã đổi ảnh đại diện.');
  };

  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Pressable
        onPress={() => void change()}
        disabled={busy}
        accessibilityLabel="Đổi ảnh đại diện"
        style={{ borderRadius: radius.round }}
      >
        <Avatar name={profile.fullName} uri={profile.avatarUrl} size={80} />
        <View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 26,
            height: 26,
            borderRadius: radius.round,
            backgroundColor: colors.primary,
            borderWidth: 2,
            borderColor: colors.card,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="camera" size={13} color={colors.onPrimary} />
        </View>
        {busy ? (
          <View
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: radius.round,
              backgroundColor: whiteAlpha(0.7),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}
      </Pressable>
      <Row gap={space.md}>
        <Pressable onPress={() => void change()} disabled={busy} hitSlop={6}>
          <T variant="caption" bold color={colors.primary}>
            {profile.avatarUrl ? 'Đổi ảnh' : 'Thêm ảnh'}
          </T>
        </Pressable>
        {profile.avatarUrl ? (
          <Pressable
            onPress={() => void run(() => saveUrl(null), 'Đã gỡ ảnh đại diện.')}
            disabled={busy}
            hitSlop={6}
          >
            <T variant="caption">Gỡ ảnh</T>
          </Pressable>
        ) : null}
      </Row>
    </View>
  );
}
