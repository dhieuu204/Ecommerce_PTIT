/**
 * Chọn địa chỉ nhận hàng ở trang đặt hàng, kèm form thêm địa chỉ mới (tỉnh/huyện/xã của GHN).
 * Giống apps/web/src/pages/checkout/checkout-parts.tsx (AddressDialog) và pages/account/addresses.tsx.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Field,
  Ionicons,
  Loading,
  Row,
  SelectField,
  Sheet,
  T,
  notify,
} from '@/components/ui';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { Address, Place, WardPlace } from '@/lib/types';
import { colors, radius, space } from '@/theme';

const ADDRESSES_KEY = ['shopping', 'addresses'] as const;

export function AddressSheet({
  visible,
  onClose,
  currentId,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  currentId: string;
  onPick: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const list = useQuery({
    queryKey: ADDRESSES_KEY,
    queryFn: () => api<Address[]>(`${API.user}/me/addresses`),
    enabled: visible,
  });
  const close = () => {
    setAdding(false);
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={adding ? 'Thêm địa chỉ mới' : 'Địa chỉ nhận hàng'}
    >
      {adding ? (
        <AddressForm
          isFirst={(list.data?.length ?? 0) === 0}
          onCancel={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            onPick(id);
            close();
          }}
        />
      ) : list.isPending ? (
        <Loading full={false} />
      ) : (
        <View style={{ gap: space.sm }}>
          {(list.data ?? []).map((a) => {
            const on = a.id === currentId;
            return (
              <Pressable
                key={a.id}
                onPress={() => {
                  onPick(a.id);
                  close();
                }}
                style={{
                  borderWidth: 1,
                  borderColor: on ? colors.primary : colors.border,
                  backgroundColor: on ? colors.primarySoft : colors.card,
                  borderRadius: radius.md,
                  padding: space.md,
                  gap: 2,
                }}
              >
                <Row gap={6}>
                  <T bold>{a.receiverName}</T>
                  <T muted>{a.phone}</T>
                  {a.isDefault ? <Badge label="Mặc định" tone="primary" /> : null}
                </Row>
                <T variant="caption">
                  {a.street}, {a.wardName}, {a.districtName}, {a.provinceName}
                </T>
              </Pressable>
            );
          })}
          <Button
            title="Thêm địa chỉ mới"
            variant="outline"
            icon="add"
            onPress={() => setAdding(true)}
          />
        </View>
      )}
    </Sheet>
  );
}

/** Form thêm địa chỉ (POST /me/addresses) */
export function AddressForm({
  isFirst,
  onSaved,
  onCancel,
}: {
  isFirst: boolean;
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const user = useCurrentUser();
  const qc = useQueryClient();
  const [receiverName, setReceiverName] = useState(isFirst ? (user?.fullName ?? '') : '');
  const [phone, setPhone] = useState('');
  const [provinceId, setProvinceId] = useState<number | null>(null);
  const [districtId, setDistrictId] = useState<number | null>(null);
  const [wardCode, setWardCode] = useState<string | null>(null);
  const [street, setStreet] = useState('');
  const [isDefault, setIsDefault] = useState(isFirst);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const provinces = useQuery({
    queryKey: ['shopping', 'locations', 'provinces'],
    queryFn: () => api<Place[]>(`${API.market}/locations/provinces`),
    staleTime: Infinity,
  });
  const districts = useQuery({
    queryKey: ['shopping', 'locations', 'districts', provinceId],
    queryFn: () => api<Place[]>(`${API.market}/locations/provinces/${provinceId}/districts`),
    enabled: !!provinceId,
    staleTime: Infinity,
  });
  const wards = useQuery({
    queryKey: ['shopping', 'locations', 'wards', districtId],
    queryFn: () => api<WardPlace[]>(`${API.market}/locations/districts/${districtId}/wards`),
    enabled: !!districtId,
    staleTime: Infinity,
  });

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!receiverName.trim()) e.receiverName = 'Vui lòng nhập họ tên người nhận.';
    if (!phone.trim()) e.phone = 'Vui lòng nhập số điện thoại.';
    if (!provinceId) e.provinceId = 'Vui lòng chọn tỉnh/thành.';
    if (!districtId) e.districtId = 'Vui lòng chọn quận/huyện.';
    if (!wardCode) e.wardCode = 'Vui lòng chọn phường/xã.';
    if (!street.trim()) e.street = 'Vui lòng nhập số nhà, tên đường.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const created = await api<Address>(`${API.user}/me/addresses`, {
        method: 'POST',
        body: {
          receiverName: receiverName.trim(),
          phone: phone.trim(),
          provinceId,
          districtId,
          wardCode,
          street: street.trim(),
          isDefault,
        },
      });
      await qc.invalidateQueries({
        predicate: (q) => JSON.stringify(q.queryKey).includes('address'),
      });
      notify('Đã thêm địa chỉ.');
      onSaved(created.id);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setErrors({ form: err instanceof Error ? err.message : 'Có lỗi xảy ra.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      <Field
        label="Họ tên người nhận"
        value={receiverName}
        onChangeText={setReceiverName}
        error={errors.receiverName}
      />
      <Field
        label="Số điện thoại"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={errors.phone}
      />
      <SelectField
        label="Tỉnh/Thành phố"
        searchable
        value={provinceId}
        placeholder={provinces.isPending ? 'Đang tải…' : 'Chọn tỉnh/thành'}
        options={(provinces.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
        onChange={(v) => {
          setProvinceId(v);
          setDistrictId(null);
          setWardCode(null);
        }}
        error={errors.provinceId}
      />
      <SelectField
        label="Quận/Huyện"
        searchable
        disabled={!provinceId}
        value={districtId}
        placeholder="Chọn quận/huyện"
        options={(districts.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
        onChange={(v) => {
          setDistrictId(v);
          setWardCode(null);
        }}
        error={errors.districtId}
      />
      <SelectField
        label="Phường/Xã"
        searchable
        disabled={!districtId}
        value={wardCode}
        placeholder="Chọn phường/xã"
        options={(wards.data ?? []).map((p) => ({ value: p.code, label: p.name }))}
        onChange={setWardCode}
        error={errors.wardCode}
      />
      <Field
        label="Địa chỉ cụ thể"
        placeholder="Số nhà, tên đường"
        value={street}
        onChangeText={setStreet}
        error={errors.street}
      />
      <Pressable
        disabled={isFirst}
        onPress={() => setIsDefault((d) => !d)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Ionicons
          name={isDefault ? 'checkbox' : 'square-outline'}
          size={20}
          color={colors.primary}
        />
        <T>Đặt làm địa chỉ mặc định</T>
      </Pressable>
      {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      <Row>
        {onCancel ? <Button title="Quay lại" variant="secondary" flex onPress={onCancel} /> : null}
        <Button title="Lưu địa chỉ" flex loading={busy} onPress={submit} />
      </Row>
    </View>
  );
}
