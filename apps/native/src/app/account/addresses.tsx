import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  confirm,
  EmptyState,
  Field,
  Ionicons,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  Sheet,
  T,
} from '@/components/ui';
import { apiFieldErrors, PHONE_PATTERN } from '@/features/account/form';
import { LocationFields, type LocationValue } from '@/features/account/location-fields';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { LIMITS } from '@/lib/limits';
import type { Address } from '@/lib/types';
import { colors } from '@/theme';

const KEY = ['account', 'addresses'] as const;

/** Sổ địa chỉ (ACC-05): thêm, sửa, xóa, đặt mặc định */
export default function AddressesScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Sổ địa chỉ' }} />
      <AddressBook />
    </RequireAuth>
  );
}

function AddressBook() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => api<Address[]>(`${API.user}/me/addresses`),
  });
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const setDefault = useMutation({
    mutationFn: (id: string) => api(`${API.user}/me/addresses/${id}/default`, { method: 'POST' }),
    onSuccess: async () => {
      await refresh();
      notify('Đã đặt làm địa chỉ mặc định.');
    },
    onError: notifyError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${API.user}/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await refresh();
      notify('Đã xóa địa chỉ.');
    },
    onError: notifyError,
  });

  const items = list.data ?? [];
  const full = items.length >= LIMITS.maxAddresses;

  return (
    <Screen
      onRefresh={() => void list.refetch()}
      refreshing={list.isRefetching}
      footer={
        <Button
          title={full ? `Tối đa ${LIMITS.maxAddresses} địa chỉ` : 'Thêm địa chỉ mới'}
          icon="add"
          disabled={full || list.isPending}
          onPress={() => setEditing('new')}
        />
      }
    >
      <QueryView query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState
              icon="location-outline"
              title="Chưa có địa chỉ nào"
              description="Thêm địa chỉ để đặt hàng nhanh hơn."
            />
          ) : (
            <>
              <T variant="caption">
                {rows.length}/{LIMITS.maxAddresses} địa chỉ
              </T>
              {rows.map((a) => (
                <Section key={a.id}>
                  <Row between style={{ alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Row>
                        <T bold>{a.receiverName}</T>
                        <T muted>| {a.phone}</T>
                      </Row>
                      <T>{a.street}</T>
                      <T muted>
                        {a.wardName}, {a.districtName}, {a.provinceName}
                      </T>
                    </View>
                    {a.isDefault ? <Badge label="Mặc định" tone="primary" /> : null}
                  </Row>
                  <Row between>
                    <Row gap={0}>
                      <Button
                        title="Sửa"
                        icon="create-outline"
                        variant="ghost"
                        small
                        onPress={() => setEditing(a)}
                      />
                      <Button
                        title="Xóa"
                        icon="trash-outline"
                        variant="ghost"
                        small
                        onPress={async () => {
                          const ok = await confirm(
                            'Xóa địa chỉ này?',
                            a.isDefault
                              ? 'Đây là địa chỉ mặc định. Sau khi xóa, địa chỉ mới nhất còn lại sẽ thành mặc định.'
                              : 'Địa chỉ sẽ bị xóa khỏi sổ, không khôi phục được.',
                            'Xóa',
                            true,
                          );
                          if (ok) remove.mutate(a.id);
                        }}
                      />
                    </Row>
                    {!a.isDefault ? (
                      <Button
                        title="Đặt làm mặc định"
                        variant="outline"
                        small
                        loading={setDefault.isPending && setDefault.variables === a.id}
                        disabled={setDefault.isPending}
                        onPress={() => setDefault.mutate(a.id)}
                      />
                    ) : null}
                  </Row>
                </Section>
              ))}
            </>
          )
        }
      </QueryView>
      <AddressSheet
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        editing={editing}
        isFirst={items.length === 0}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </Screen>
  );
}

/** Bảng thêm/sửa địa chỉ */
function AddressSheet({
  editing,
  isFirst,
  onClose,
  onSaved,
}: {
  editing: Address | 'new' | null;
  isFirst: boolean;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const current = editing && editing !== 'new' ? editing : null;
  const user = useCurrentUser();
  const [receiverName, setReceiverName] = useState(
    current?.receiverName ?? (isFirst ? (user?.fullName ?? '') : ''),
  );
  const [phone, setPhone] = useState(current?.phone ?? '');
  const [loc, setLoc] = useState<LocationValue>(
    current
      ? {
          provinceId: current.provinceId,
          districtId: current.districtId,
          wardCode: current.wardCode,
        }
      : {},
  );
  const [street, setStreet] = useState(current?.street ?? '');
  const [isDefault, setIsDefault] = useState(current?.isDefault ?? isFirst);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const lockDefault = isFirst || !!current?.isDefault;

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!receiverName.trim()) e.receiverName = 'Vui lòng nhập họ tên người nhận.';
    else if (receiverName.trim().length > 100) e.receiverName = 'Tên người nhận tối đa 100 ký tự.';
    if (!phone.trim()) e.phone = 'Vui lòng nhập số điện thoại.';
    else if (!PHONE_PATTERN.test(phone.trim())) e.phone = 'Số điện thoại gồm số 0 và 9 chữ số.';
    if (!loc.provinceId) e.provinceId = 'Vui lòng chọn tỉnh/thành.';
    if (!loc.districtId) e.districtId = 'Vui lòng chọn quận/huyện.';
    if (!loc.wardCode) e.wardCode = 'Vui lòng chọn phường/xã.';
    if (!street.trim()) e.street = 'Vui lòng nhập số nhà, tên đường.';
    else if (street.trim().length > 200) e.street = 'Địa chỉ tối đa 200 ký tự.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = {
      receiverName: receiverName.trim(),
      phone: phone.trim(),
      provinceId: loc.provinceId,
      districtId: loc.districtId,
      wardCode: loc.wardCode,
      street: street.trim(),
    };
    setSaving(true);
    try {
      if (current) {
        await api(`${API.user}/me/addresses/${current.id}`, { method: 'PATCH', body });
        if (isDefault && !current.isDefault) {
          await api(`${API.user}/me/addresses/${current.id}/default`, { method: 'POST' });
        }
      } else {
        await api(`${API.user}/me/addresses`, { method: 'POST', body: { ...body, isDefault } });
      }
      await onSaved();
      notify(current ? 'Đã lưu địa chỉ.' : 'Đã thêm địa chỉ.');
      onClose();
    } catch (err) {
      setErrors(apiFieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={!!editing}
      onClose={onClose}
      title={current ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'}
      footer={<Button title={current ? 'Lưu' : 'Thêm địa chỉ'} loading={saving} onPress={submit} />}
    >
      <View style={{ gap: 12 }}>
        <Field
          label="Họ tên người nhận"
          value={receiverName}
          onChangeText={setReceiverName}
          placeholder="Ví dụ: Nguyễn Văn An"
          error={errors.receiverName}
        />
        <Field
          label="Số điện thoại"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="0912345678"
          error={errors.phone}
        />
        <LocationFields value={loc} onChange={setLoc} errors={errors} />
        <Field
          label="Số nhà, tên đường"
          value={street}
          onChangeText={setStreet}
          placeholder="Ví dụ: 12 Nguyễn Trãi"
          error={errors.street}
        />
        <Pressable
          disabled={lockDefault}
          onPress={() => setIsDefault(!isDefault)}
          style={{
            flexDirection: 'row',
            gap: 8,
            alignItems: 'center',
            opacity: lockDefault ? 0.6 : 1,
          }}
        >
          <Ionicons
            name={isDefault ? 'checkbox' : 'square-outline'}
            size={22}
            color={isDefault ? colors.primary : colors.muted}
          />
          <T>Đặt làm địa chỉ mặc định</T>
        </Pressable>
        {errors.form ? <T color={colors.danger}>{errors.form}</T> : null}
      </View>
    </Sheet>
  );
}
