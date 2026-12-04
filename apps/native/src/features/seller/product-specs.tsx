/**
 * Thương hiệu (CAT-05) và thông số (CAT-06) của form sản phẩm, port từ apps/web/src/pages/seller/product-specs.tsx
 * với cùng API: GET/POST /shops/me/brands, GET /categories/{id}/specs.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  Button,
  ErrorState,
  Field,
  IconButton,
  Ionicons,
  Loading,
  notify,
  notifyError,
  Row,
  SelectField,
  Sheet,
  T,
} from '@/components/ui';
import { API, ApiError, api } from '@/lib/api';
import type { SellerBrand, SellerProduct, SpecField } from '@/lib/catalog-types';
import { customRows, rowOfField, setField, suggestBrand, type SpecRow } from '@/lib/specs';
import { colors, space } from '@/theme';
import { newKey, type Errors } from './product-variants';

const BRANDS_PATH = `${API.market}/shops/me/brands`;
const BRANDS_KEY = ['seller', 'brands'] as const;

/** Khớp MAX_SPECS, SPEC_LABEL_MAX, SPEC_VALUE_MAX ở marketplace */
const MAX_SPECS = 40;
const LABEL_MAX = 60;
const VALUE_MAX = 200;
/** Khớp độ dài tên thương hiệu của BrandDto */
const BRAND_NAME_MIN = 2;
const BRAND_NAME_MAX = 40;

/** Lỗi của dòng thông số nằm trong `errors` với khóa spec.{id}.label / spec.{id}.value */
export const specErrorKey = (id: string, field: 'label' | 'value') => `spec.${id}.${field}`;

/** Mẫu thông số của danh mục (danh mục con chưa đặt thì theo cha) */
export function useSpecTemplate(categoryId: string) {
  return useQuery({
    queryKey: ['categories', categoryId, 'specs'],
    queryFn: () => api<SpecField[]>(`${API.market}/categories/${categoryId}/specs`),
    enabled: !!categoryId,
    staleTime: 60_000,
  });
}

// ----- Thương hiệu -----

const NONE = '';

/** Chọn thương hiệu; chưa có thì đề xuất, dùng được ngay cho hàng của shop, hiện ra sàn khi được duyệt */
export function BrandField({
  value,
  onChange,
  productName,
  current,
  error,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  productName: string;
  /** Hãng sản phẩm đang gắn: giữ được dù sàn đã ngừng dùng */
  current?: SellerProduct['brand'];
  error?: string;
}) {
  const brands = useQuery({ queryKey: BRANDS_KEY, queryFn: () => api<SellerBrand[]>(BRANDS_PATH) });
  const [proposing, setProposing] = useState(false);
  const list = useMemo(
    () => [...(brands.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [brands.data],
  );
  const suggested = value ? null : suggestBrand(productName, brands.data ?? []);
  const chosen = list.find((b) => b.id === value);
  const keptHidden = !!current && current.id === value && !chosen && brands.isSuccess;
  const options = [
    { value: NONE, label: 'Không có thương hiệu' },
    ...(keptHidden ? [{ value: current.id, label: `${current.name} (ngừng dùng)` }] : []),
    ...list.map((b) => ({
      value: b.id,
      label: `${b.name}${b.status === 'PENDING' ? ' (chờ duyệt)' : ''}`,
    })),
  ];

  return (
    <View style={{ gap: 4 }}>
      <Row gap={space.sm} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <SelectField
            label="Thương hiệu"
            value={value ?? NONE}
            options={options}
            onChange={(v) => onChange(v || null)}
            disabled={brands.isPending}
            error={error}
            searchable
          />
        </View>
        <Button
          small
          variant="outline"
          icon="add"
          title="Đề xuất"
          onPress={() => setProposing(true)}
        />
      </Row>
      {chosen?.status === 'PENDING' ? (
        <T variant="caption">
          Đang chờ sàn duyệt. Duyệt xong thương hiệu mới hiện ra cho người mua.
        </T>
      ) : keptHidden ? (
        <T variant="caption">Sàn đã ngừng dùng thương hiệu này nên không hiện ra cho người mua.</T>
      ) : suggested ? (
        <Pressable onPress={() => onChange(suggested.id)} hitSlop={6}>
          <Row gap={4}>
            <Ionicons name="sparkles-outline" size={14} color={colors.primary} />
            <T variant="caption" bold color={colors.primary}>
              Chọn {suggested.name} theo tên sản phẩm
            </T>
          </Row>
        </Pressable>
      ) : null}
      <ProposeSheet
        visible={proposing}
        onClose={() => setProposing(false)}
        onProposed={(b) => onChange(b.id)}
      />
    </View>
  );
}

function ProposeSheet({
  visible,
  onClose,
  onProposed,
}: {
  visible: boolean;
  onClose: () => void;
  onProposed: (b: SellerBrand) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setName('');
    setError('');
    onClose();
  };

  async function submit() {
    if (name.trim().length < BRAND_NAME_MIN)
      return setError(`Tên thương hiệu từ ${BRAND_NAME_MIN} đến ${BRAND_NAME_MAX} ký tự.`);
    setBusy(true);
    try {
      const brand = await api<SellerBrand>(BRANDS_PATH, {
        method: 'POST',
        body: { name: name.trim() },
      });
      queryClient.setQueryData<SellerBrand[]>(BRANDS_KEY, (old) => [
        ...(old ?? []).filter((b) => b.id !== brand.id),
        brand,
      ]);
      onProposed(brand);
      notify(`Đã gửi đề xuất thương hiệu ${brand.name}.`);
      close();
    } catch (e) {
      if (e instanceof ApiError && (e.code.startsWith('BRAND_') || e.fields.name))
        setError(e.fields.name ?? e.message);
      else notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={() => !busy && close()}
      title="Đề xuất thương hiệu"
      footer={<Button title="Gửi đề xuất" loading={busy} onPress={() => void submit()} />}
    >
      <View style={{ gap: space.sm }}>
        <T muted>Gắn được ngay cho hàng của bạn, hiện ra cho người mua sau khi sàn duyệt.</T>
        <Field
          label="Tên thương hiệu *"
          value={name}
          maxLength={BRAND_NAME_MAX}
          onChangeText={(t) => {
            setName(t);
            setError('');
          }}
          onSubmitEditing={() => void submit()}
          returnKeyType="send"
          error={error || undefined}
        />
      </View>
    </Sheet>
  );
}

// ----- Thông số -----

/** Các ô theo mẫu của danh mục, rồi các dòng tự thêm */
export function SpecEditor({
  categoryId,
  rows,
  errors,
  onChange,
}: {
  categoryId: string;
  rows: SpecRow[];
  errors: Errors;
  onChange: (rows: SpecRow[]) => void;
}) {
  const template = useSpecTemplate(categoryId);
  if (!categoryId) return <T muted>Chọn danh mục để hiện các ô thông số.</T>;
  if (template.isPending) return <Loading full={false} />;
  if (template.isError)
    return <ErrorState error={template.error} onRetry={() => void template.refetch()} />;
  const fields = template.data;
  const custom = customRows(rows, fields);
  const patch = (id: string, next: Partial<SpecRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...next } : r)));
  const rowError = (id: string) =>
    errors[specErrorKey(id, 'value')] ?? errors[specErrorKey(id, 'label')];
  const customError = (id: string) =>
    errors[specErrorKey(id, 'label')] ?? errors[specErrorKey(id, 'value')];

  return (
    <View style={{ gap: space.md }}>
      {fields.map((f) => {
        const row = rowOfField(rows, f);
        const error = row ? rowError(row.id) : undefined;
        const set = (value: string) => onChange(setField(rows, f, value, newKey()));
        if (f.options?.length) {
          const cur = row?.value ?? '';
          const options = [
            { value: '', label: 'Không có' },
            ...(cur && !f.options.includes(cur)
              ? [{ value: cur, label: `${cur} (không còn trong danh sách)` }]
              : []),
            ...f.options.map((o) => ({ value: o, label: o })),
          ];
          return (
            <SelectField
              key={f.key}
              label={f.label}
              value={cur}
              options={options}
              onChange={set}
              error={error}
            />
          );
        }
        return (
          <Field
            key={f.key}
            label={f.label}
            value={row?.value ?? ''}
            maxLength={VALUE_MAX}
            onChangeText={set}
            error={error}
          />
        );
      })}

      <View style={{ gap: space.sm }}>
        <T variant="label">Thông số khác</T>
        {custom.map((r) => (
          <View key={r.id} style={{ gap: 4 }}>
            <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 2 }}>
                <Field
                  placeholder="Tên, ví dụ Chất liệu"
                  maxLength={LABEL_MAX}
                  value={r.label}
                  // Đổi tên ô của danh mục cũ thì thành dòng tự thêm
                  onChangeText={(t) => patch(r.id, { label: t, key: undefined })}
                />
              </View>
              <View style={{ flex: 3 }}>
                <Field
                  placeholder="Giá trị, ví dụ Titan"
                  maxLength={VALUE_MAX}
                  value={r.value}
                  onChangeText={(t) => patch(r.id, { value: t })}
                />
              </View>
              <IconButton
                name="trash-outline"
                onPress={() => onChange(rows.filter((x) => x.id !== r.id))}
              />
            </Row>
            {customError(r.id) ? (
              <T variant="caption" color={colors.danger}>
                {customError(r.id)}
              </T>
            ) : null}
          </View>
        ))}
        <Button
          small
          variant="outline"
          icon="add"
          title="Thêm thông số"
          disabled={rows.length >= MAX_SPECS}
          onPress={() => onChange([...rows, { id: newKey(), label: '', value: '' }])}
        />
      </View>
    </View>
  );
}
