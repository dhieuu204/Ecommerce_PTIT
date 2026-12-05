/**
 * Khu Cộng tác viên › Hồ sơ (P7, AFF-01, AFF-05), như apps/web/src/pages/affiliate/profile.tsx: thông tin đã duyệt,
 * đổi tài khoản nhận tiền (đổi ngay, không cần duyệt lại; máy chủ chặn khi đang có yêu cầu rút chưa xong).
 */
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Badge, Button, Loading, notify, Screen, Section, T } from '@/components/ui';
import {
  BankAccountFields,
  checkBank,
  type BankValue,
} from '@/features/account/bank-account-fields';
import { apiFieldErrors } from '@/features/account/form';
import { toCardName } from '@/features/account/shop-parts';
import { MY_AFFILIATE_KEY, useMyAffiliate } from '@/features/affiliate/hooks';
import type { Affiliate, MyAffiliate } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { safeHref } from '@/lib/rich-text';
import { colors, space } from '@/theme';

export default function AffiliateProfileScreen() {
  const me = useMyAffiliate();
  const a = me.data?.affiliate;
  return (
    <Screen padded edges={[]} refreshing={me.isRefetching} onRefresh={() => void me.refetch()}>
      <Stack.Screen options={{ title: 'Hồ sơ cộng tác viên' }} />
      {!a ? (
        <Loading full={false} />
      ) : (
        <View style={{ gap: space.md }}>
          <Section
            title="Thông tin"
            right={
              <Badge
                label={a.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đang bị khóa'}
                tone={a.status === 'ACTIVE' ? 'success' : 'warning'}
              />
            }
          >
            <Item label="Tên hiển thị">{a.displayName}</Item>
            <Item label="Mã cộng tác viên">{a.code ?? '—'}</Item>
            <Item label="Số điện thoại">{a.phone}</Item>
            <Item label="Được duyệt lúc">{a.approvedAt ? formatDateTime(a.approvedAt) : '—'}</Item>
            <View style={{ gap: 2 }}>
              <T variant="caption">Kênh bán hàng</T>
              {a.channels.map((c) => {
                // Chỉ mở link https (lọc như chữ định dạng), còn lại hiện chữ
                const href = safeHref(c);
                return href?.startsWith('https://') ? (
                  <T
                    key={c}
                    numberOfLines={1}
                    color={colors.primary}
                    onPress={() => void Linking.openURL(href).catch(() => undefined)}
                  >
                    {c}
                  </T>
                ) : (
                  <T key={c} numberOfLines={1}>
                    {c}
                  </T>
                );
              })}
            </View>
          </Section>
          <BankCard key={JSON.stringify(a.bankAccount)} affiliate={a} />
        </View>
      )}
    </Screen>
  );
}

function Item({ label, children }: { label: string; children: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="caption">{label}</T>
      <T bold>{children}</T>
    </View>
  );
}

function BankCard({ affiliate: a }: { affiliate: Affiliate }) {
  const qc = useQueryClient();
  const [v, setV] = useState<BankValue>(a.bankAccount);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const dirty =
    v.bankName !== a.bankAccount.bankName ||
    v.accountNumber !== a.bankAccount.accountNumber ||
    v.accountName !== a.bankAccount.accountName;

  const save = async () => {
    const e = checkBank(v);
    setErrors(e);
    if (Object.keys(e).length || saving) return;
    setSaving(true);
    try {
      await api<MyAffiliate>(`${API.market}/affiliates/me/bank-account`, {
        method: 'PATCH',
        body: {
          bankAccount: {
            bankName: v.bankName,
            accountNumber: v.accountNumber.trim(),
            accountName: toCardName(v.accountName.trim()),
          },
        },
      });
      await qc.invalidateQueries({ queryKey: MY_AFFILIATE_KEY });
      notify('Đã đổi tài khoản nhận tiền.');
    } catch (err) {
      setErrors(apiFieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Tài khoản nhận hoa hồng">
      <T variant="caption">
        Đổi ngay, không cần duyệt lại; không đổi được khi đang có yêu cầu rút tiền chưa xong.
      </T>
      <BankAccountFields value={v} onChange={setV} errors={errors} />
      {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      <Button
        title="Lưu tài khoản"
        loading={saving}
        disabled={!dirty}
        onPress={() => void save()}
      />
    </Section>
  );
}
