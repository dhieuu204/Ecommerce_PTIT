/**
 * Đăng ký cộng tác viên (P7, AFF-01), như apps/web/src/pages/affiliate/apply.tsx: lần đầu, chờ duyệt, hoặc sửa và
 * nộp lại sau khi bị từ chối. Đã được duyệt thì sang khu Cộng tác viên.
 */
import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Redirect, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Field,
  IconButton,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
  type IconName,
} from '@/components/ui';
import {
  BankAccountFields,
  checkBank,
  EMPTY_BANK,
  type BankValue,
} from '@/features/account/bank-account-fields';
import { apiFieldErrors, PHONE_PATTERN } from '@/features/account/form';
import { toCardName } from '@/features/account/shop-parts';
import { MY_AFFILIATE_KEY, useMyAffiliate } from '@/features/affiliate/hooks';
import type { Affiliate, MyAffiliate } from '@/lib/affiliate-types';
import { API, api } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { formatDateTime } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const MAX_CHANNELS = 3;
const NAME_MIN = 2;
const NAME_MAX = 60;
const CHANNEL = /^https?:\/\/\S+\.\S+/;

/** Ba bước hoạt động của cộng tác viên, nói đúng luật đã chốt (P7) */
const STEPS: Array<{ icon: IconName; title: string; text: string }> = [
  {
    icon: 'link-outline',
    title: 'Lấy link sản phẩm',
    text: 'Chọn sản phẩm có hoa hồng, sao chép link rồi chia sẻ trên kênh của bạn.',
  },
  {
    icon: 'bag-handle-outline',
    title: 'Người mua đặt qua link',
    text: 'Mọi sản phẩm có hoa hồng của shop đó trong đơn đều được tính cho bạn.',
  },
  {
    icon: 'cash-outline',
    title: 'Nhận hoa hồng',
    text: 'Hoa hồng sang khả dụng khi đơn hoàn tất, rút về tài khoản ngân hàng.',
  },
];

interface ApplyForm {
  displayName: string;
  channels: string[];
  phone: string;
  bank: BankValue;
}

const fromAffiliate = (a: Affiliate | null): ApplyForm => ({
  displayName: a?.displayName ?? '',
  channels: a?.channels.length ? a.channels : [''],
  phone: a?.phone ?? '',
  bank: a ? { ...a.bankAccount } : EMPTY_BANK,
});

export default function AffiliateApplyScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Đăng ký cộng tác viên' }} />
      <AffiliateApply />
    </RequireAuth>
  );
}

function AffiliateApply() {
  const me = useMyAffiliate();
  if (me.isPending) return <Loading />;
  const status = me.data?.status ?? 'NONE';
  if (status === 'ACTIVE' || status === 'SUSPENDED') return <Redirect href="/affiliate" />;
  return (
    <Screen padded edges={[]} refreshing={me.isRefetching} onRefresh={() => void me.refetch()}>
      <View style={{ gap: space.md }}>
        <Section>
          <T variant="title">Cộng tác viên {BRAND}</T>
          <T variant="caption">
            Giới thiệu sản phẩm điện tử của các shop trên sàn và nhận hoa hồng do shop trả.
          </T>
          {STEPS.map((s, i) => (
            <Row key={s.title} gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.round,
                  backgroundColor: colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={s.icon} size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <T bold>
                  {i + 1}. {s.title}
                </T>
                <T variant="caption">{s.text}</T>
              </View>
            </Row>
          ))}
        </Section>
        {status === 'PENDING' && me.data?.affiliate ? (
          <PendingCard affiliate={me.data.affiliate} />
        ) : (
          <ApplyFormCard my={me.data ?? { status: 'NONE', affiliate: null }} />
        )}
      </View>
    </Screen>
  );
}

function PendingCard({ affiliate: a }: { affiliate: Affiliate }) {
  return (
    <Section>
      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
        <Ionicons name="time-outline" size={26} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <T variant="subtitle">Hồ sơ đang chờ duyệt</T>
          <T variant="caption">
            Gửi lúc {formatDateTime(a.createdAt)}. Bạn sẽ nhận thông báo và email khi có kết quả.
          </T>
        </View>
      </Row>
      <Info label="Tên hiển thị" value={a.displayName} />
      <Info label="Số điện thoại" value={a.phone} />
      <Info label="Kênh bán hàng" value={a.channels.join('\n')} />
      <Info
        label="Tài khoản nhận tiền"
        value={`${a.bankAccount.bankName} · ${a.bankAccount.accountNumber} · ${a.bankAccount.accountName}`}
      />
    </Section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="caption">{label}</T>
      <T bold>{value}</T>
    </View>
  );
}

function ApplyFormCard({ my }: { my: MyAffiliate }) {
  const qc = useQueryClient();
  const rejected = my.status === 'REJECTED';
  const [v, setV] = useState<ApplyForm>(() => fromAffiliate(rejected ? my.affiliate : null));
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  // Mã chống gửi lặp: giữ nguyên khi bấm lại cùng nội dung, đổi khi nội dung đổi hoặc gửi xong
  const attempt = useRef<{ key: string; payload: string } | null>(null);

  const setChannel = (i: number, url: string) =>
    setV((old) => ({ ...old, channels: old.channels.map((c, k) => (k === i ? url : c)) }));

  const validate = () => {
    const e: Record<string, string> = {};
    const n = v.displayName.trim().length;
    if (n < NAME_MIN || n > NAME_MAX)
      e.displayName = `Tên hiển thị từ ${NAME_MIN} đến ${NAME_MAX} ký tự.`;
    if (!v.phone) e.phone = 'Vui lòng nhập số điện thoại.';
    else if (!PHONE_PATTERN.test(v.phone)) e.phone = 'Số điện thoại gồm số 0 và 9 chữ số.';
    v.channels.forEach((c, i) => {
      if (!CHANNEL.test(c.trim()))
        e[`channels.${i}`] = 'Nhập đường dẫn bắt đầu bằng http:// hoặc https://.';
    });
    Object.assign(e, checkBank(v.bank));
    if (!agree) e.agree = 'Bạn cần đồng ý để nộp hồ sơ.';
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length || submitting) return;
    const body = {
      displayName: v.displayName.trim(),
      channels: v.channels.map((c) => c.trim()).filter(Boolean),
      phone: v.phone,
      bankAccount: {
        bankName: v.bank.bankName,
        accountNumber: v.bank.accountNumber.trim(),
        accountName: toCardName(v.bank.accountName.trim()),
      },
    };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload)
      attempt.current = { key: Crypto.randomUUID(), payload };
    setSubmitting(true);
    try {
      await api<MyAffiliate>(`${API.market}/affiliates/me/application`, {
        method: 'POST',
        idempotencyKey: attempt.current.key,
        body,
      });
      attempt.current = null;
      notify('Đã gửi hồ sơ cộng tác viên, chờ sàn duyệt.');
      await qc.invalidateQueries({ queryKey: MY_AFFILIATE_KEY });
    } catch (err) {
      setErrors(apiFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Section title={rejected ? 'Sửa hồ sơ và nộp lại' : 'Hồ sơ cộng tác viên'}>
      {rejected && my.affiliate?.rejectReason ? (
        <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: 10 }}>
          <T color={colors.danger}>Hồ sơ trước bị từ chối: {my.affiliate.rejectReason}</T>
        </View>
      ) : null}
      <Field
        label="Tên hiển thị"
        placeholder="Ví dụ: Review Công Nghệ"
        maxLength={NAME_MAX}
        value={v.displayName}
        onChangeText={(x) => setV((o) => ({ ...o, displayName: x }))}
        error={errors.displayName}
        hint="Shop thấy tên này ở đơn đặt qua link của bạn."
      />
      <Field
        label="Số điện thoại"
        placeholder="0912345678"
        keyboardType="phone-pad"
        maxLength={10}
        value={v.phone}
        onChangeText={(x) => setV((o) => ({ ...o, phone: x.replace(/\D/g, '') }))}
        error={errors.phone}
      />
      <View style={{ gap: 6 }}>
        <T bold>Kênh bán hàng</T>
        <T variant="caption">
          Trang Facebook, TikTok, YouTube hoặc website, tối đa {MAX_CHANNELS} kênh
        </T>
        {v.channels.map((c, i) => (
          <Row key={i} gap={6} style={{ alignItems: 'flex-start' }}>
            <Field
              style={{ flex: 1 }}
              placeholder="https://www.tiktok.com/@kenh-cua-ban"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={c}
              onChangeText={(x) => setChannel(i, x)}
              error={errors[`channels.${i}`]}
            />
            {v.channels.length > 1 ? (
              <IconButton
                name="trash-outline"
                color={colors.danger}
                accessibilityLabel={`Bỏ kênh ${i + 1}`}
                onPress={() =>
                  setV((o) => ({ ...o, channels: o.channels.filter((_, k) => k !== i) }))
                }
              />
            ) : null}
          </Row>
        ))}
        {v.channels.length < MAX_CHANNELS ? (
          <Pressable onPress={() => setV((o) => ({ ...o, channels: [...o.channels, ''] }))}>
            <T bold color={colors.primary}>
              + Thêm kênh
            </T>
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        <T bold>Tài khoản nhận hoa hồng</T>
        <T variant="caption">
          Mỗi lần rút tiền đều được sàn duyệt; đổi tài khoản sau này không cần duyệt lại hồ sơ.
        </T>
        <BankAccountFields
          value={v.bank}
          onChange={(bank) => setV((o) => ({ ...o, bank }))}
          errors={errors}
        />
      </View>
      <Pressable
        onPress={() => setAgree((a) => !a)}
        style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}
      >
        <Ionicons
          name={agree ? 'checkbox' : 'square-outline'}
          size={22}
          color={agree ? colors.primary : errors.agree ? colors.danger : colors.muted}
        />
        <T style={{ flex: 1 }}>
          Tôi hiểu hoa hồng chỉ tính cho đơn hoàn tất; đơn hủy, giao thất bại hoặc trả hàng thì hoa
          hồng được trừ tương ứng. Tự mua qua link của mình không có hoa hồng.
        </T>
      </Pressable>
      {errors.agree && !agree ? (
        <T variant="caption" color={colors.danger}>
          {errors.agree}
        </T>
      ) : null}
      {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      <Button
        title={rejected ? 'Nộp lại hồ sơ' : 'Gửi hồ sơ'}
        loading={submitting}
        onPress={() => void submit()}
      />
    </Section>
  );
}
