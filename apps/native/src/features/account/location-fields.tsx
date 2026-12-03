import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { SelectField } from '@/components/ui';
import { API, api } from '@/lib/api';
import type { Place, WardPlace } from '@/lib/types';

export interface LocationValue {
  provinceId?: number;
  districtId?: number;
  wardCode?: string;
}

const STALE = 60 * 60 * 1000;

/** Ba ô chọn Tỉnh → Huyện → Xã (mã GHN). Chọn tỉnh khác thì xóa huyện, xã đã chọn. */
export function LocationFields({
  value,
  onChange,
  errors = {},
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
  errors?: { provinceId?: string; districtId?: string; wardCode?: string };
}) {
  const provinces = useQuery({
    queryKey: ['locations', 'provinces'],
    queryFn: () => api<Place[]>(`${API.market}/locations/provinces`),
    staleTime: STALE,
  });
  const districts = useQuery({
    queryKey: ['locations', 'districts', value.provinceId],
    queryFn: () => api<Place[]>(`${API.market}/locations/provinces/${value.provinceId}/districts`),
    enabled: !!value.provinceId,
    staleTime: STALE,
  });
  const wards = useQuery({
    queryKey: ['locations', 'wards', value.districtId],
    queryFn: () => api<WardPlace[]>(`${API.market}/locations/districts/${value.districtId}/wards`),
    enabled: !!value.districtId,
    staleTime: STALE,
  });
  return (
    <View style={{ gap: 12 }}>
      <SelectField
        label="Tỉnh / Thành phố"
        searchable
        placeholder={provinces.isPending ? 'Đang tải…' : 'Chọn tỉnh/thành'}
        value={value.provinceId}
        options={(provinces.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
        onChange={(id) => onChange({ provinceId: id })}
        error={errors.provinceId}
      />
      <SelectField
        label="Quận / Huyện"
        searchable
        placeholder="Chọn quận/huyện"
        disabled={!value.provinceId}
        value={value.districtId}
        options={(districts.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
        onChange={(id) => onChange({ provinceId: value.provinceId, districtId: id })}
        error={errors.districtId}
      />
      <SelectField
        label="Phường / Xã"
        searchable
        placeholder="Chọn phường/xã"
        disabled={!value.districtId}
        value={value.wardCode}
        options={(wards.data ?? []).map((w) => ({ value: w.code, label: w.name }))}
        onChange={(code) => onChange({ ...value, wardCode: code })}
        error={errors.wardCode}
      />
    </View>
  );
}
