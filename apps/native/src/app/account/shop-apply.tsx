import { openSiteLink } from '@/lib/site-link';
import { usePaymentConfig } from '@/hooks/use-public-config';
import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  SelectField,
  T,
} from '@/components/ui';
import { apiFieldErrors, PHONE_PATTERN } from '@/features/account/form';
import { LocationFields } from '@/features/account/location-fields';
import { toCardName } from '@/features/account/shop-parts';
import { MY_SHOP_KEY, useMyShop } from '@/hooks/use-my-shop';
import { API, api, ApiError, fileField } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { BANKS } from '@/lib/banks';
import { formatDate, ratePercent } from '@/lib/format';
import { LIMITS } from '@/lib/limits';
import type { MyShop, ShopView } from '@/lib/types';
import { colors, radius, whiteAlpha } from '@/theme';

interface ApplyForm {
  name: string;
  description: string;
  logoUrl: string;
  phone: string;
  provinceId?: number;
  districtId?: number;
  wardCode?: string;
  street: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

const DESCRIPTION_MAX = 3000;

/** Điền sẵn từ hồ sơ đã nộp (bị từ chối hoặc đang chờ) để sửa và nộp lại */
const fromShop = (shop: ShopView | null): ApplyForm => ({
  name: shop?.name ?? '',
  description: shop?.description ?? '',
  logoUrl: shop?.logoUrl ?? '',
  phone: shop?.phone ?? '',
  provinceId: shop?.pickupAddress?.provinceId,
  districtId: shop?.pickupAddress?.districtId,
  wardCode: shop?.pickupAddress?.wardCode,
  street: shop?.pickupAddress?.street ?? '',
  bankName: shop?.bankAccount?.bankName ?? '',
  accountNumber: shop?.bankAccount?.accountNumber ?? '',
  accountName: shop?.bankAccount?.accountName ?? '',
});

/** Đăng ký mở shop (SHP-01): một màn dài 3 phần đánh số */
export default function ShopApplyScreen() {
  return (
    <RequireAuth>
      <ShopApply />
    </RequireAuth>
  );
}

function ShopApply() {
  const shop = useMyShop();
  if (shop.isPending) return <Loading />;
  if (shop.data?.status === 'ACTIVE' || shop.data?.status === 'SUSPENDED') {
    return (
      <View style={{ flex: 1, padding: 16, gap: 12, justifyContent: 'center' }}>
        <T variant="subtitle">Bạn đã có shop</T>
        <Button title="Về Shop của tôi" onPress={() => router.replace('/account/my-shop')} />
      </View>
    );
  }
  return <ApplyFormView myShop={shop.data ?? null} />;
}

function ApplyFormView({ myShop }: { myShop: MyShop | null }) {
  const user = useCurrentUser();
  const qc = useQueryClient();
  const status = myShop?.status ?? 'NONE';
  const app = myShop?.application ?? null;
  const resubmit = status === 'REJECTED' || status === 'PENDING';
  const [v, setV] = useState<ApplyForm>(() => fromShop(resubmit ? (myShop?.shop ?? null) : null));
  const [agree, setAgree] = useState(false);
  /** Phí sàn đang áp dụng (cấu hình payment-service), không ghi cứng */
  const fee = usePaymentConfig()?.settings.platform_fee_percent_x100;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const set = <K extends keyof ApplyForm>(k: K, val: ApplyForm[K]) =>
    setV((s) => ({ ...s, [k]: val }));
  // Mã chống gửi lặp: giữ nguyên khi bấm gửi lại cùng nội dung (mạng chập chờn), đổi khi nội dung đổi
  const attempt = useRef<{ key: string; payload: string } | null>(null);

  const validate = () => {
    const e: Record<string, string> = {};
    const n = v.name.trim().length;
    if (n === 0) e.name = 'Vui lòng nhập tên shop.';
    else if (n < 3 || n > 80) e.name = 'Tên shop từ 3 đến 80 ký tự.';
    if (!v.phone.trim()) e.phone = 'Vui lòng nhập số điện thoại shop.';
    else if (!PHONE_PATTERN.test(v.phone.trim())) e.phone = 'Số điện thoại gồm số 0 và 9 chữ số.';
    if (!v.logoUrl) e.logoUrl = 'Vui lòng tải logo shop.';
    if (!v.description.trim()) e.description = 'Vui lòng nhập mô tả shop.';
    else if (v.description.length > DESCRIPTION_MAX) e.description = 'Mô tả tối đa 3000 ký tự.';
    if (!v.provinceId) e['pickupAddress.provinceId'] = 'Vui lòng chọn tỉnh/thành.';
    if (!v.districtId) e['pickupAddress.districtId'] = 'Vui lòng chọn quận/huyện.';
    if (!v.wardCode) e['pickupAddress.wardCode'] = 'Vui lòng chọn phường/xã.';
    if (!v.street.trim()) e['pickupAddress.street'] = 'Vui lòng nhập số nhà, tên đường.';
    else if (v.street.length > 200) e['pickupAddress.street'] = 'Địa chỉ tối đa 200 ký tự.';
    if (!v.bankName) e['bankAccount.bankName'] = 'Vui lòng chọn ngân hàng.';
    if (!v.accountNumber) e['bankAccount.accountNumber'] = 'Vui lòng nhập số tài khoản.';
    else if (!/^\d{6,20}$/.test(v.accountNumber))
      e['bankAccount.accountNumber'] = 'Số tài khoản gồm 6 đến 20 chữ số.';
    if (!v.accountName.trim()) e['bankAccount.accountName'] = 'Vui lòng nhập tên chủ tài khoản.';
    else if (v.accountName.length > 100)
      e['bankAccount.accountName'] = 'Tên chủ tài khoản tối đa 100 ký tự.';
    if (!agree) e.agree = 'Bạn cần đồng ý quy định người bán để nộp hồ sơ.';
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      notify('Hồ sơ còn thiếu hoặc sai, bạn kiểm tra các ô báo đỏ.');
      return;
    }
    const body = {
      name: v.name.trim(),
      description: v.description.trim(),
      logoUrl: v.logoUrl,
      phone: v.phone.trim(),
      pickupAddress: {
        provinceId: v.provinceId,
        districtId: v.districtId,
        wardCode: v.wardCode,
        street: v.street.trim(),
      },
      bankAccount: {
        bankName: v.bankName,
        accountNumber: v.accountNumber.trim(),
        accountName: toCardName(v.accountName.trim()),
      },
    };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload)
      attempt.current = { key: Crypto.randomUUID(), payload };
    setSubmitting(true);
    try {
      const result = await api<MyShop>(`${API.market}/shops/me/applications`, {
        method: 'POST',
        body,
        idempotencyKey: attempt.current.key,
      });
      qc.setQueryData([...MY_SHOP_KEY, user?.id], result);
      notify('Đã nộp hồ sơ mở shop. Admin sẽ duyệt sớm.');
      router.replace('/account/my-shop');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SHOP_NAME_TAKEN') {
        setErrors({ name: err.message });
      } else if (err instanceof ApiError && err.code === 'SHOP_ALREADY_ACTIVE') {
        notify(err.message);
        await qc.invalidateQueries({ queryKey: MY_SHOP_KEY });
        router.replace('/account/my-shop');
      } else {
        const f = apiFieldErrors(err);
        setErrors(f);
        notify(f.form ?? (err instanceof Error ? err.message : 'Chưa nộp được hồ sơ.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          title={submitting ? 'Đang nộp hồ sơ…' : 'Nộp hồ sơ'}
          icon="send-outline"
          loading={submitting}
          onPress={() => void submit()}
        />
      }
    >
      <Stack.Screen options={{ title: resubmit ? 'Sửa hồ sơ mở shop' : 'Đăng ký mở shop' }} />
      <T muted>Điền đủ 3 phần rồi nộp. Admin duyệt xong là bạn bán được hàng.</T>
      {status === 'REJECTED' && app?.rejectReason ? (
        <View
          style={{
            flexDirection: 'row',
            gap: 8,
            backgroundColor: colors.dangerSoft,
            borderRadius: radius.sm,
            padding: 10,
          }}
        >
          <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
          <T style={{ flex: 1 }}>
            Hồ sơ phiên bản {app.version} bị từ chối
            {app.decidedAt ? ` ngày ${formatDate(app.decidedAt)}` : ''}. Lý do: {app.rejectReason}
          </T>
        </View>
      ) : null}
      {status === 'PENDING' ? (
        <View
          style={{
            flexDirection: 'row',
            gap: 8,
            backgroundColor: colors.infoSoft,
            borderRadius: radius.sm,
            padding: 10,
          }}
        >
          <Ionicons name="information-circle-outline" size={18} color={colors.info} />
          <T style={{ flex: 1 }}>
            Hồ sơ phiên bản {app?.version} đang chờ duyệt. Nộp bản này sẽ thay bản đang chờ.
          </T>
        </View>
      ) : null}

      <Section title="1. Thông tin shop">
        <Field
          label="Tên shop"
          placeholder="Ví dụ: Shop An Phát"
          value={v.name}
          onChangeText={(x) => set('name', x)}
          error={errors.name}
          hint="Tên là duy nhất trên sàn. Đổi tên sau này phải được duyệt lại."
        />
        <Field
          label="Số điện thoại shop"
          placeholder="0912345678"
          keyboardType="phone-pad"
          maxLength={10}
          value={v.phone}
          onChangeText={(x) => set('phone', x.replace(/\D/g, ''))}
          error={errors.phone}
        />
        <LogoUpload
          value={v.logoUrl}
          error={errors.logoUrl}
          onUploaded={(url) => {
            set('logoUrl', url);
            setErrors((e) => ({ ...e, logoUrl: '' }));
          }}
          onError={(message) => setErrors((e) => ({ ...e, logoUrl: message }))}
        />
        <Row between>
          <T variant="label">Mô tả shop</T>
          <T variant="caption">
            {v.description.length.toLocaleString('vi-VN')}/{DESCRIPTION_MAX.toLocaleString('vi-VN')}
          </T>
        </Row>
        <Field
          multiline
          numberOfLines={4}
          maxLength={DESCRIPTION_MAX}
          style={{ minHeight: 96 }}
          textAlignVertical="top"
          placeholder="Ví dụ: Chuyên điện thoại và phụ kiện chính hãng, bảo hành 12 tháng."
          value={v.description}
          onChangeText={(x) => set('description', x)}
          error={errors.description}
        />
      </Section>

      <Section title="2. Địa chỉ lấy hàng">
        <T variant="caption">Shipper GHN tới đây lấy hàng.</T>
        <LocationFields
          value={{ provinceId: v.provinceId, districtId: v.districtId, wardCode: v.wardCode }}
          onChange={(loc) => setV((s) => ({ ...s, ...loc }))}
          errors={{
            provinceId: errors['pickupAddress.provinceId'],
            districtId: errors['pickupAddress.districtId'],
            wardCode: errors['pickupAddress.wardCode'],
          }}
        />
        <Field
          label="Số nhà, tên đường"
          placeholder="Ví dụ: Số 8 Trần Thái Tông"
          maxLength={200}
          value={v.street}
          onChangeText={(x) => set('street', x)}
          error={errors['pickupAddress.street']}
        />
      </Section>

      <Section title="3. Tài khoản ngân hàng nhận tiền bán hàng">
        <T variant="caption">Đổi tài khoản sau này phải được duyệt lại.</T>
        <SelectField
          label="Ngân hàng"
          searchable
          placeholder="Chọn ngân hàng"
          value={v.bankName || null}
          options={BANKS.map((b) => ({ value: b as string, label: b }))}
          onChange={(x) => set('bankName', x)}
          error={errors['bankAccount.bankName']}
        />
        <Field
          label="Số tài khoản"
          placeholder="6 đến 20 chữ số"
          keyboardType="number-pad"
          maxLength={20}
          value={v.accountNumber}
          onChangeText={(x) => set('accountNumber', x.replace(/\D/g, ''))}
          error={errors['bankAccount.accountNumber']}
        />
        <Field
          label="Tên chủ tài khoản"
          placeholder="NGUYEN VAN AN"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={100}
          value={v.accountName}
          onChangeText={(x) => set('accountName', toCardName(x))}
          error={errors['bankAccount.accountName']}
          hint="Viết hoa không dấu, như trên thẻ."
        />
      </Section>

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
          Tôi đồng ý{' '}
          <T bold color={colors.primary} onPress={() => openSiteLink('/trang/quy-dinh-nguoi-ban')}>
            Quy định người bán
          </T>{' '}
          và phí sàn{fee === undefined ? '' : ` ${ratePercent(fee)}`} trên mỗi đơn giao thành công.
        </T>
      </Pressable>
      {errors.agree && !agree ? (
        <T variant="caption" color={colors.danger}>
          {errors.agree}
        </T>
      ) : null}
      <T variant="caption">Nộp xong bạn theo dõi kết quả ở mục Shop của tôi.</T>
    </Screen>
  );
}

/** Tải logo: bấm ô vuông chọn ảnh, tải lên ngay (POST /uploads/shop-logo) rồi hiện ảnh xem trước */
function LogoUpload({
  value,
  error,
  onUploaded,
  onError,
}: {
  value: string;
  error?: string;
  onUploaded: (url: string) => void;
  onError: (message: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    if (a.mimeType && !['image/jpeg', 'image/png', 'image/webp'].includes(a.mimeType))
      return onError('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    if (a.fileSize && a.fileSize > LIMITS.shopLogoMaxMb * 1024 * 1024)
      return onError(`Ảnh tối đa ${LIMITS.shopLogoMaxMb} MB.`);
    const form = new FormData();
    form.append('file', fileField(a));
    setUploading(true);
    try {
      const { url } = await api<{ url: string }>(`${API.market}/uploads/shop-logo`, {
        method: 'POST',
        formData: form,
      });
      onUploaded(url);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Chưa tải được ảnh, bạn thử lại.');
    } finally {
      setUploading(false);
    }
  };
  return (
    <Row style={{ alignItems: 'flex-start' }} gap={12}>
      <Pressable
        onPress={() => void pick()}
        disabled={uploading}
        style={{
          width: 96,
          height: 96,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderStyle: value && !error ? 'solid' : 'dashed',
          borderColor: error ? colors.danger : colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          backgroundColor: colors.subtle,
        }}
      >
        {value ? (
          <Img uri={value} size={92} />
        ) : (
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Ionicons name="image-outline" size={24} color={colors.muted} />
            <T variant="caption">Bấm để tải logo</T>
          </View>
        )}
        {uploading ? (
          <View
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: whiteAlpha(0.6),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        <T variant="label">Logo shop</T>
        {error ? (
          <T variant="caption" color={colors.danger}>
            {error}
          </T>
        ) : (
          <T variant="caption">
            JPG, PNG hoặc WebP, tối đa {LIMITS.shopLogoMaxMb} MB. Nên dùng ảnh vuông.
          </T>
        )}
        {value ? (
          <Button
            title="Đổi logo"
            variant="outline"
            small
            onPress={() => void pick()}
            disabled={uploading}
          />
        ) : null}
      </View>
    </Row>
  );
}
