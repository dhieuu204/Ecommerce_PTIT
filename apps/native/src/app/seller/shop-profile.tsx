import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';
import {
  Badge,
  Button,
  Divider,
  ErrorState,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  notifyError,
  Row,
  Screen,
  Section,
  SelectField,
  Sheet,
  T,
} from '@/components/ui';
import { LocationFields } from '@/features/account/location-fields';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';
import { MY_SHOP_KEY, useMyShop } from '@/hooks/use-my-shop';
import type { BankAccount } from '@/lib/after-sales-types';
import { API, ApiError, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { BANKS } from '@/lib/banks';
import { formatDate, formatDateTime, maskAccount } from '@/lib/format';
import { LIMITS } from '@/lib/limits';
import type { MyShop, ShopView } from '@/lib/types';
import { colors, radius, whiteAlpha } from '@/theme';

/** Logo: JPG/PNG/WebP, tối đa 2 MB (máy chủ kiểm lại theo cấu hình của nó) */
const LOGO_MAX_MB = 2;
/** Báo "đã duyệt" của yêu cầu đổi chỉ hiện trong 7 ngày sau khi duyệt */
const APPROVED_NOTICE_DAYS = 7;

type ChangeField = 'name' | 'bankAccount';

interface EditForm {
  description: string;
  phone: string;
  logoUrl: string;
  pickupAddress: { provinceId?: number; districtId?: number; wardCode?: string; street: string };
}

function defaults(shop: ShopView): EditForm {
  return {
    description: shop.description ?? '',
    phone: shop.phone ?? '',
    logoUrl: shop.logoUrl ?? '',
    pickupAddress: {
      provinceId: shop.pickupAddress?.provinceId,
      districtId: shop.pickupAddress?.districtId,
      wardCode: shop.pickupAddress?.wardCode,
      street: shop.pickupAddress?.street ?? '',
    },
  };
}

const bankText = (b: BankAccount) =>
  `${b.bankName} · ${maskAccount(b.accountNumber)} · ${b.accountName}`;

/**
 * Kênh người bán › Hồ sơ shop (SHP-03).
 * - Mô tả, logo, SĐT, địa chỉ lấy hàng, nhận COD: PATCH /shops/me, dùng ngay.
 * - Tên shop, tài khoản ngân hàng: POST /shops/me/change-requests, admin duyệt lại.
 */
export default function ShopProfileScreen() {
  const shop = useMyShop();
  if (shop.isPending) {
    return (
      <>
        <Stack.Screen options={{ title: 'Hồ sơ shop' }} />
        <Loading />
      </>
    );
  }
  if (shop.isError || !shop.data?.shop) {
    return (
      <>
        <Stack.Screen options={{ title: 'Hồ sơ shop' }} />
        <ErrorState
          error={shop.error ?? new Error('Không tìm thấy shop.')}
          onRetry={() => void shop.refetch()}
        />
      </>
    );
  }
  const data = shop.data;
  const current = data.shop!;
  // Shop bị đình chỉ: API sửa hồ sơ trả 409 SHOP_NOT_ACTIVE nên khóa các nút sửa
  const suspended = data.status === 'SUSPENDED';
  return (
    <Screen onRefresh={() => void shop.refetch()} refreshing={shop.isRefetching}>
      <Stack.Screen options={{ title: 'Hồ sơ shop' }} />
      <View style={{ gap: 12 }}>
        <T variant="caption">Thông tin người mua nhìn thấy và dùng khi giao hàng, nhận tiền.</T>
        <ShopHero shop={current} />
        <ChangeRequestBanner data={data} />
        <CoverCard shop={current} suspended={suspended} />
        <EditNowCard
          key={`${current.id}-${current.description}-${current.phone}-${current.logoUrl}-${current.pickupAddress?.fullText}`}
          shop={current}
          suspended={suspended}
        />
        <CodCard shop={current} suspended={suspended} />
        <ReviewCard data={data} suspended={suspended} />
      </View>
    </Screen>
  );
}

/** Dải đầu trang: logo, tên shop, trạng thái */
function ShopHero({ shop }: { shop: ShopView }) {
  return (
    <View
      style={{ backgroundColor: colors.primary, borderRadius: radius.lg, padding: 16, gap: 10 }}
    >
      <Row gap={12}>
        <Img
          uri={shop.logoUrl}
          size={64}
          style={{ borderRadius: radius.md, backgroundColor: colors.card }}
        />
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="title" color={colors.onPrimary} numberOfLines={2}>
            {shop.name}
          </T>
          <Badge
            label={shop.status === 'SUSPENDED' ? 'Bị đình chỉ' : 'Đang hoạt động'}
            tone={shop.status === 'SUSPENDED' ? 'warning' : 'success'}
          />
        </View>
      </Row>
      <T color={colors.onPrimary}>Mở shop từ {formatDate(shop.createdAt)}</T>
      {shop.phone ? <T color={colors.onPrimary}>☎ {shop.phone}</T> : null}
      {shop.pickupAddress ? <T color={colors.onPrimary}>📍 {shop.pickupAddress.fullText}</T> : null}
      {shop.status === 'SUSPENDED' && shop.suspendReason ? (
        <T color={colors.onPrimary}>Lý do đình chỉ: {shop.suspendReason}</T>
      ) : null}
    </View>
  );
}

/** Giá trị cũ → mới của một yêu cầu đổi */
function ChangeLines({
  shop,
  change,
  rejected,
}: {
  shop: ShopView;
  change: NonNullable<MyShop['changeRequest']>['change'];
  rejected?: boolean;
}) {
  if (!change) return null;
  return (
    <View style={{ gap: 6, marginTop: 6 }}>
      {change.fields.includes('name') ? (
        <View>
          <T variant="caption">TÊN SHOP</T>
          <T>
            {!rejected ? (
              <T muted style={{ textDecorationLine: 'line-through' }}>
                {shop.name}
              </T>
            ) : null}
            {!rejected ? ' → ' : ''}
            <T bold>{change.name}</T>
          </T>
        </View>
      ) : null}
      {change.fields.includes('bankAccount') && change.bankAccount ? (
        <View>
          <T variant="caption">NGÂN HÀNG</T>
          <T>
            {shop.bankAccount && !rejected ? (
              <T muted style={{ textDecorationLine: 'line-through' }}>
                {bankText(shop.bankAccount)}
              </T>
            ) : null}
            {shop.bankAccount && !rejected ? ' → ' : ''}
            <T bold>{bankText(change.bankAccount)}</T>
          </T>
        </View>
      ) : null}
    </View>
  );
}

/** Banner yêu cầu đổi đang chờ / bị từ chối / vừa được duyệt */
function ChangeRequestBanner({ data }: { data: MyShop }) {
  const req = data.changeRequest;
  const shop = data.shop!;
  if (!req) return null;
  if (req.status === 'PENDING') {
    return (
      <View
        style={{
          backgroundColor: colors.warningSoft,
          borderRadius: radius.md,
          padding: 12,
          gap: 2,
        }}
      >
        <Row gap={8}>
          <Ionicons name="time-outline" size={20} color={colors.warning} />
          <T bold style={{ flex: 1 }}>
            Yêu cầu đổi thông tin đang chờ duyệt
          </T>
        </Row>
        <T variant="caption">
          Phiên bản {req.version} · gửi lúc {formatDateTime(req.submittedAt)}. Shop vẫn bán bằng
          thông tin cũ cho tới khi được duyệt.
        </T>
        <ChangeLines shop={shop} change={req.change} />
      </View>
    );
  }
  if (req.status === 'REJECTED') {
    return (
      <View
        style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: 12, gap: 4 }}
      >
        <Row gap={8}>
          <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
          <T bold style={{ flex: 1 }}>
            Yêu cầu đổi thông tin chưa được duyệt
          </T>
        </Row>
        <T>
          <T bold>Lý do:</T> {req.rejectReason}
        </T>
        <T variant="caption">
          Phiên bản {req.version} · quyết định lúc {formatDateTime(req.decidedAt)}. Bạn có thể sửa
          và gửi yêu cầu mới ở mục "Thông tin cần duyệt lại".
        </T>
        <T variant="caption" bold>
          Bạn đã yêu cầu đổi thành:
        </T>
        <ChangeLines shop={shop} change={req.change} rejected />
      </View>
    );
  }
  const recent =
    req.status === 'APPROVED' &&
    req.decidedAt &&
    Date.now() - new Date(req.decidedAt).getTime() < APPROVED_NOTICE_DAYS * 86_400_000;
  if (!recent) return null;
  return (
    <View style={{ backgroundColor: colors.successSoft, borderRadius: radius.md, padding: 12 }}>
      <T>
        Yêu cầu đổi thông tin (phiên bản {req.version}) đã được duyệt lúc{' '}
        {formatDateTime(req.decidedAt)}.
      </T>
    </View>
  );
}

function SuspendedNote() {
  return (
    <View style={{ backgroundColor: colors.warningSoft, padding: 8, borderRadius: radius.md }}>
      <T variant="caption">Shop đang bị đình chỉ nên tạm chưa sửa được hồ sơ shop.</T>
    </View>
  );
}

/** Thông tin sửa ngay: mô tả, logo, SĐT, địa chỉ lấy hàng */
function EditNowCard({ shop, suspended }: { shop: ShopView; suspended: boolean }) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const base = defaults(shop);
  const [v, setV] = useState<EditForm>(base);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const p = v.pickupAddress;
  const pickupChanged =
    p.provinceId !== base.pickupAddress.provinceId ||
    p.districtId !== base.pickupAddress.districtId ||
    p.wardCode !== base.pickupAddress.wardCode ||
    p.street.trim() !== base.pickupAddress.street;
  const changed = {
    description: v.description.trim() !== base.description,
    phone: v.phone.trim() !== base.phone,
    logoUrl: v.logoUrl !== base.logoUrl,
    pickupAddress: pickupChanged,
  };
  const dirty = Object.values(changed).some(Boolean);

  async function pickLogo() {
    const [a] = await pickImages(1);
    if (!a) return;
    const err = checkImage(a, LOGO_MAX_MB);
    if (err) {
      notify(err);
      return;
    }
    setUploading(true);
    try {
      const res = await uploadImage<{ url: string }>(`${API.market}/uploads/shop-logo`, a);
      setV((x) => ({ ...x, logoUrl: res.url }));
      setErrors((e) => ({ ...e, logoUrl: undefined }));
      notify('Đã tải logo. Bấm "Lưu thay đổi" để dùng logo mới.');
    } catch (e) {
      notify(uploadError(e, LOGO_MAX_MB));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!v.description.trim()) e.description = 'Vui lòng nhập mô tả shop.';
    else if (v.description.trim().length > 3000) e.description = 'Mô tả tối đa 3000 ký tự.';
    if (!/^0\d{9}$/.test(v.phone.trim())) e.phone = 'Số điện thoại gồm số 0 và 9 chữ số.';
    if (!p.street.trim()) e['pickupAddress.street'] = 'Vui lòng nhập số nhà, tên đường.';
    else if (p.street.trim().length > 200) e['pickupAddress.street'] = 'Địa chỉ tối đa 200 ký tự.';
    if (changed.pickupAddress) {
      if (!p.provinceId) e['pickupAddress.provinceId'] = 'Vui lòng chọn tỉnh/thành.';
      if (!p.districtId) e['pickupAddress.districtId'] = 'Vui lòng chọn quận/huyện.';
      if (!p.wardCode) e['pickupAddress.wardCode'] = 'Vui lòng chọn phường/xã.';
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    if (changed.description) body.description = v.description.trim();
    if (changed.phone) body.phone = v.phone.trim();
    if (changed.logoUrl) body.logoUrl = v.logoUrl;
    if (changed.pickupAddress) body.pickupAddress = { ...p, street: p.street.trim() };
    setSaving(true);
    try {
      const result = await api<MyShop>(`${API.market}/shops/me`, { method: 'PATCH', body });
      queryClient.setQueryData([...MY_SHOP_KEY, user?.id], result);
      notify('Đã lưu thông tin shop.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SHOP_NOT_ACTIVE') {
        notify(err.message);
        void queryClient.invalidateQueries({ queryKey: MY_SHOP_KEY });
      } else if (err instanceof ApiError && Object.keys(err.fields).length) {
        setErrors(err.fields);
      } else {
        notifyError(err);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="Thông tin sửa ngay">
      <T variant="caption">Lưu là áp dụng luôn, không cần chờ duyệt.</T>
      <Row gap={12}>
        <Pressable onPress={() => void pickLogo()} disabled={uploading || suspended}>
          <Img
            uri={v.logoUrl || null}
            size={80}
            style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border }}
          />
          {uploading ? (
            <View
              style={{
                position: 'absolute',
                inset: 0,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: whiteAlpha(0.7),
              }}
            >
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Button
            small
            variant="outline"
            icon="camera-outline"
            title="Đổi logo"
            disabled={uploading || suspended}
            onPress={() => void pickLogo()}
          />
          <T variant="caption">JPG, PNG hoặc WebP, tối đa {LOGO_MAX_MB} MB.</T>
          {changed.logoUrl ? (
            <T variant="caption" bold color={colors.warning}>
              Logo mới chưa lưu
            </T>
          ) : null}
          {errors.logoUrl ? (
            <T variant="caption" color={colors.danger}>
              {errors.logoUrl}
            </T>
          ) : null}
        </View>
      </Row>
      <Field
        label="Mô tả shop *"
        value={v.description}
        multiline
        maxLength={3000}
        onChangeText={(t) => setV((x) => ({ ...x, description: t }))}
        error={errors.description}
        hint={`${v.description.length}/3000 ký tự`}
      />
      <Field
        label="Số điện thoại shop *"
        value={v.phone}
        keyboardType="phone-pad"
        maxLength={10}
        onChangeText={(t) => setV((x) => ({ ...x, phone: t }))}
        error={errors.phone}
      />
      <View style={{ backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 10 }}>
        <View>
          <T bold>Địa chỉ lấy hàng</T>
          <T variant="caption">GHN tới lấy hàng ở địa chỉ này.</T>
        </View>
        <LocationFields
          value={p}
          onChange={(loc) => {
            setV((x) => ({ ...x, pickupAddress: { street: x.pickupAddress.street, ...loc } }));
            setErrors((e) => ({
              ...e,
              'pickupAddress.provinceId': undefined,
              'pickupAddress.districtId': undefined,
              'pickupAddress.wardCode': undefined,
            }));
          }}
          errors={{
            provinceId: errors['pickupAddress.provinceId'],
            districtId: errors['pickupAddress.districtId'],
            wardCode: errors['pickupAddress.wardCode'],
          }}
        />
        <Field
          label="Số nhà, tên đường *"
          value={p.street}
          maxLength={200}
          onChangeText={(t) =>
            setV((x) => ({ ...x, pickupAddress: { ...x.pickupAddress, street: t } }))
          }
          error={errors['pickupAddress.street']}
        />
      </View>
      {suspended ? <SuspendedNote /> : null}
      <Row gap={8}>
        {dirty ? (
          <Button
            flex
            variant="ghost"
            title="Hoàn tác"
            disabled={saving}
            onPress={() => {
              setV(defaults(shop));
              setErrors({});
            }}
          />
        ) : null}
        <Button
          flex
          title="Lưu thay đổi"
          loading={saving}
          disabled={!dirty || uploading || suspended}
          onPress={save}
        />
      </Row>
    </Section>
  );
}

/** Công tắc nhận COD (COD-01): đổi là lưu ngay, áp dụng cho đơn đặt sau đó */
/**
 * Ảnh bìa gian hàng (SHP-07): tải lên rồi lưu ngay (PATCH /shops/me), như web. Chưa có ảnh thì trang shop dùng nền
 * ghép từ ảnh sản phẩm.
 */
function CoverCard({ shop, suspended }: { shop: ShopView; suspended: boolean }) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);

  const save = async (coverUrl: string | null) => {
    const result = await api<MyShop>(`${API.market}/shops/me`, {
      method: 'PATCH',
      body: { coverUrl },
    });
    queryClient.setQueryData([...MY_SHOP_KEY, user?.id], result);
    void queryClient.invalidateQueries({ queryKey: ['shopping', 'public-shop', shop.id] });
  };

  const upload = async () => {
    const [asset] = await pickImages(1);
    if (!asset) return;
    const problem = checkImage(asset, LIMITS.shopCoverMaxMb);
    if (problem) return notify(problem);
    setBusy('upload');
    try {
      const { url } = await uploadImage<{ url: string }>(`${API.market}/uploads/shop-cover`, asset);
      await save(url);
      notify('Đã đổi ảnh bìa gian hàng.');
    } catch (e) {
      notify(uploadError(e, LIMITS.shopCoverMaxMb));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await save(null);
      notify('Đã gỡ ảnh bìa.');
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Ảnh bìa gian hàng">
      <T variant="caption">
        Hiện ở đầu trang shop, phía sau logo. Nên dùng ảnh ngang tỉ lệ 4:1 (ví dụ 1600 × 400 điểm
        ảnh), JPG, PNG hoặc WebP, tối đa {LIMITS.shopCoverMaxMb} MB.
      </T>
      {shop.coverUrl ? (
        <Img
          uri={shop.coverUrl}
          style={{ width: '100%', aspectRatio: 4, borderRadius: radius.md }}
        />
      ) : (
        <View
          style={{
            width: '100%',
            aspectRatio: 4,
            borderRadius: radius.md,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <T variant="caption">Chưa có ảnh bìa</T>
        </View>
      )}
      <Row>
        <Button
          title={shop.coverUrl ? 'Đổi ảnh bìa' : 'Tải ảnh bìa'}
          icon="camera-outline"
          variant="outline"
          small
          loading={busy === 'upload'}
          disabled={busy !== null || suspended}
          onPress={() => void upload()}
        />
        {shop.coverUrl ? (
          <Button
            title="Gỡ ảnh bìa"
            variant="ghost"
            small
            loading={busy === 'remove'}
            disabled={busy !== null || suspended}
            onPress={() => void remove()}
          />
        ) : null}
      </Row>
    </Section>
  );
}

function CodCard({ shop, suspended }: { shop: ShopView; suspended: boolean }) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const toggle = async (on: boolean) => {
    setSaving(true);
    try {
      const result = await api<MyShop>(`${API.market}/shops/me`, {
        method: 'PATCH',
        body: { codEnabled: on },
      });
      queryClient.setQueryData([...MY_SHOP_KEY, user?.id], result);
      notify(on ? 'Đã bật nhận COD.' : 'Đã tắt nhận COD.');
    } catch (e) {
      notifyError(e);
      void queryClient.invalidateQueries({ queryKey: MY_SHOP_KEY });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Section title="Thanh toán khi nhận hàng (COD)">
      <T variant="caption">
        Người mua trả tiền mặt cho GHN khi nhận hàng; sàn đối soát với GHN rồi chuyển tiền vào ví
        của shop.
      </T>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <T bold>Nhận đơn COD</T>
          <T variant="caption">
            Tắt thì người mua chỉ trả trước được qua VNPay khi mua hàng của shop. Đơn COD đã đặt vẫn
            giữ nguyên.
          </T>
        </View>
        {saving ? <ActivityIndicator color={colors.muted} /> : null}
        <Switch
          value={shop.codEnabled}
          onValueChange={(on) => void toggle(on)}
          disabled={saving || suspended}
          trackColor={{ true: colors.primary }}
        />
      </Row>
    </Section>
  );
}

/** Thông tin cần duyệt lại: tên shop, tài khoản ngân hàng */
function ReviewCard({ data, suspended }: { data: MyShop; suspended: boolean }) {
  const shop = data.shop!;
  const [dialog, setDialog] = useState<ChangeField | null>(null);
  const pending = data.changeRequest?.status === 'PENDING' ? data.changeRequest : null;
  const pendingFields = pending?.change?.fields ?? [];
  const rows: Array<{ field: ChangeField; label: string; value: string }> = [
    { field: 'name', label: 'Tên shop', value: shop.name ?? '' },
    {
      field: 'bankAccount',
      label: 'Tài khoản ngân hàng',
      value: shop.bankAccount ? bankText(shop.bankAccount) : 'Chưa có',
    },
  ];
  return (
    <Section title="Thông tin cần duyệt lại">
      <T variant="caption">
        Đổi tên shop hoặc tài khoản nhận tiền phải được admin duyệt. Trong lúc chờ, shop vẫn dùng
        thông tin cũ.
      </T>
      {rows.map((r, i) => (
        <View key={r.field} style={{ gap: 6 }}>
          {i > 0 ? <Divider /> : null}
          <T variant="caption">{r.label.toUpperCase()}</T>
          <T>{r.value}</T>
          <Row gap={8} wrap>
            {pendingFields.includes(r.field) ? (
              <Badge label="Đang chờ duyệt đổi" tone="warning" />
            ) : null}
            <Button
              small
              variant="outline"
              title="Yêu cầu đổi"
              disabled={suspended}
              onPress={() => setDialog(r.field)}
            />
          </Row>
        </View>
      ))}
      {suspended ? <SuspendedNote /> : null}
      <ChangeRequestSheet field={dialog} data={data} onClose={() => setDialog(null)} />
    </Section>
  );
}

/**
 * Hộp "Yêu cầu đổi" tên shop hoặc tài khoản ngân hàng (SHP-03).
 * Yêu cầu mới thay yêu cầu đang chờ, nên mục đang chờ khác được gửi kèm để không bị mất.
 */
function ChangeRequestSheet({
  field,
  data,
  onClose,
}: {
  field: ChangeField | null;
  data: MyShop;
  onClose: () => void;
}) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const shop = data.shop!;
  const pending = data.changeRequest?.status === 'PENDING' ? data.changeRequest.change : undefined;
  const keyRef = useRef(Crypto.randomUUID());
  const [name, setName] = useState('');
  const [bank, setBank] = useState<BankAccount>({
    bankName: '',
    accountNumber: '',
    accountName: '',
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [lastField, setLastField] = useState<ChangeField | null>(null);

  // Mỗi lần mở: điền giá trị đang dùng (hoặc giá trị đang chờ) và sinh mã chống gửi lặp mới
  if (field !== lastField) {
    setLastField(field);
    if (field) {
      setName(pending?.name ?? shop.name ?? '');
      setBank(
        pending?.bankAccount ??
          shop.bankAccount ?? { bankName: '', accountNumber: '', accountName: '' },
      );
      setErrors({});
      keyRef.current = Crypto.randomUUID();
    }
  }

  /** Mục đang chờ khác mục đang sửa: gửi kèm để yêu cầu mới không làm mất nó */
  const keepName = field === 'bankAccount' && !!pending?.fields.includes('name');
  const keepBank = field === 'name' && !!pending?.fields.includes('bankAccount');

  async function submit() {
    const e: Record<string, string> = {};
    if (field === 'name') {
      const t = name.trim();
      if (t.length < 3 || t.length > 80) e.name = 'Tên shop từ 3 đến 80 ký tự.';
    } else {
      if (!bank.bankName) e.bankName = 'Vui lòng chọn ngân hàng.';
      if (!/^\d{6,20}$/.test(bank.accountNumber.trim()))
        e.accountNumber = 'Số tài khoản gồm 6 đến 20 chữ số.';
      if (!bank.accountName.trim()) e.accountName = 'Vui lòng nhập tên chủ tài khoản.';
      else if (bank.accountName.trim().length > 100)
        e.accountName = 'Tên chủ tài khoản tối đa 100 ký tự.';
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    if (field === 'name' || keepName) body.name = field === 'name' ? name.trim() : pending!.name;
    if (field === 'bankAccount' || keepBank) {
      body.bankAccount =
        field === 'bankAccount'
          ? {
              bankName: bank.bankName,
              accountNumber: bank.accountNumber.trim(),
              accountName: bank.accountName.trim().toUpperCase(),
            }
          : pending!.bankAccount;
    }
    setBusy(true);
    try {
      const result = await api<MyShop>(`${API.market}/shops/me/change-requests`, {
        method: 'POST',
        body,
        idempotencyKey: keyRef.current,
      });
      queryClient.setQueryData([...MY_SHOP_KEY, user?.id], result);
      notify('Đã gửi yêu cầu đổi. Admin sẽ duyệt trong thời gian sớm nhất.');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'NOTHING_TO_CHANGE') {
          setErrors({
            [field === 'name' ? 'name' : 'accountNumber']:
              'Giá trị mới đang giống thông tin hiện tại, bạn sửa lại nhé.',
          });
          return;
        }
        if (err.code === 'SHOP_NAME_TAKEN') {
          setErrors({ name: err.message });
          return;
        }
        if (err.code === 'SHOP_NOT_ACTIVE') {
          notify(err.message);
          onClose();
          void queryClient.invalidateQueries({ queryKey: MY_SHOP_KEY });
          return;
        }
        if (Object.keys(err.fields).length) {
          const f = err.fields;
          setErrors({
            name: f.name,
            bankName: f['bankAccount.bankName'],
            accountNumber: f['bankAccount.accountNumber'],
            accountName: f['bankAccount.accountName'],
          });
          return;
        }
      }
      notifyError(err);
    } finally {
      setBusy(false);
    }
  }

  const current = shop.bankAccount;
  return (
    <Sheet
      visible={!!field}
      onClose={onClose}
      title={field === 'name' ? 'Yêu cầu đổi tên shop' : 'Yêu cầu đổi tài khoản ngân hàng'}
      footer={<Button title="Gửi yêu cầu" loading={busy} onPress={submit} />}
    >
      <View style={{ gap: 12 }}>
        <T variant="caption">
          Admin duyệt xong thông tin mới mới được dùng. Trong lúc chờ, shop vẫn bán bằng thông tin
          cũ.
        </T>
        <View style={{ backgroundColor: colors.primarySoft, padding: 10, borderRadius: radius.md }}>
          <T>
            <T muted>Đang dùng: </T>
            <T bold>{field === 'name' ? shop.name : current ? bankText(current) : 'Chưa có'}</T>
          </T>
        </View>
        {field === 'name' ? (
          <Field
            label="Tên shop mới *"
            value={name}
            maxLength={80}
            onChangeText={setName}
            error={errors.name}
          />
        ) : (
          <>
            <SelectField
              label="Ngân hàng *"
              value={bank.bankName || null}
              options={BANKS.map((b) => ({ value: b, label: b }))}
              onChange={(b) => setBank((x) => ({ ...x, bankName: b }))}
              placeholder="Chọn ngân hàng"
              error={errors.bankName}
              searchable
            />
            <Field
              label="Số tài khoản *"
              value={bank.accountNumber}
              keyboardType="number-pad"
              maxLength={20}
              onChangeText={(t) => setBank((x) => ({ ...x, accountNumber: t.replace(/\D/g, '') }))}
              error={errors.accountNumber}
            />
            <Field
              label="Tên chủ tài khoản *"
              value={bank.accountName}
              autoCapitalize="characters"
              maxLength={100}
              onChangeText={(t) => setBank((x) => ({ ...x, accountName: t }))}
              error={errors.accountName}
              hint="Viết hoa không dấu, đúng như trên thẻ."
            />
          </>
        )}
        {keepName || keepBank || (field && pending?.fields.includes(field)) ? (
          <View
            style={{ backgroundColor: colors.warningSoft, padding: 10, borderRadius: radius.md }}
          >
            <T variant="caption">
              Bạn đang có một yêu cầu đổi chờ duyệt. Gửi yêu cầu này sẽ thay yêu cầu cũ.
              {keepName ? ` Tên shop mới "${pending?.name}" vẫn được giữ trong yêu cầu.` : ''}
              {keepBank && pending?.bankAccount
                ? ` Tài khoản ${pending.bankAccount.bankName} ${maskAccount(pending.bankAccount.accountNumber)} vẫn được giữ trong yêu cầu.`
                : ''}
            </T>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
