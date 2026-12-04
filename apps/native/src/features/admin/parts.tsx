/**
 * Khối giao diện dùng chung của khu quản trị: danh sách có tab/tìm kiếm/tải thêm, ô nhập tiền, chọn biên lai.
 * Bảng nhập lý do ở components/reason-sheet.tsx, ảnh cần đăng nhập ở components/private-image.tsx.
 */
import type { QueryKey } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useState, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';
import { PagedList } from '@/components/paged-list';
import { Button, Chip, Field, notify, notifyError, Row, T, type IconName } from '@/components/ui';
import type { RequestOptions } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadImage } from '@/lib/image-upload';
import { LIMITS } from '@/lib/limits';
import { usePagedList } from '@/lib/paging';
import { colors, radius, space } from '@/theme';

/**
 * Màn hình danh sách quản trị: tab trạng thái (tùy chọn), ô tìm (tùy chọn), bộ lọc phụ,
 * danh sách phân trang tải thêm khi cuộn. `query` là tham số gửi API (ngoài page/pageSize).
 */
export function AdminList<T>({
  queryKey,
  path,
  query,
  renderItem,
  keyOf,
  header,
  emptyTitle = 'Chưa có dữ liệu',
  emptyText,
  emptyIcon = 'file-tray-outline',
  pageSize = 20,
}: {
  queryKey: QueryKey;
  path: string;
  query: RequestOptions['query'];
  renderItem: (item: T) => ReactElement;
  keyOf: (item: T) => string;
  /** Phần trên danh sách (tab, ô tìm, bộ lọc) */
  header?: ReactNode;
  emptyTitle?: string;
  emptyText?: string;
  emptyIcon?: IconName;
  pageSize?: number;
}) {
  const list = usePagedList<T>(queryKey, path, query, { pageSize });
  return (
    <PagedList
      list={list}
      renderItem={renderItem}
      keyOf={keyOf}
      header={header}
      showTotal
      emptyIcon={emptyIcon}
      emptyTitle={emptyTitle}
      emptyText={emptyText}
    />
  );
}

/** Ô tìm kiếm trên đầu danh sách */
export function SearchBar({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View
      style={{ backgroundColor: colors.card, paddingHorizontal: space.md, paddingTop: space.sm }}
    >
      <Field
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
    </View>
  );
}

/** Hàng chip lọc (một lựa chọn), cuộn ngang */
export function FilterChips<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: Array<{ value: V; label: string }>;
  onChange: (v: V) => void;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.card,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
      }}
    >
      <Row wrap gap={6}>
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            active={o.value === value}
            onPress={() => onChange(o.value)}
          />
        ))}
      </Row>
    </View>
  );
}

/** Ô nhập số tiền VND (chỉ nhận chữ số, hiện dấu chấm ngăn cách) */
export function MoneyField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <Field
      label={label}
      keyboardType="number-pad"
      value={value === null ? '' : formatNumber(value)}
      onChangeText={(t) => {
        const digits = t.replace(/\D/g, '');
        onChange(digits ? Number(digits) : null);
      }}
      placeholder="0"
      error={error}
      hint={hint ?? 'đồng'}
    />
  );
}

/**
 * Chọn ảnh biên lai/chứng từ (JPG, PNG, WebP) từ thư viện ảnh và tải ngay lên `uploadPath`
 * (multipart, trường `file`); trả khóa ảnh để gửi kèm.
 */
export function ReceiptPicker({
  uploadPath,
  value,
  onChange,
  label = 'Ảnh biên lai',
}: {
  uploadPath: string;
  value: { key: string; uri: string } | null;
  onChange: (v: { key: string; uri: string } | null) => void;
  label?: string;
}) {
  const [uploading, setUploading] = useState(false);
  async function pick() {
    const [asset] = await pickImages(1);
    if (!asset) return;
    const err = checkImage(asset, LIMITS.receiptMaxMb);
    if (err) {
      notify(err);
      return;
    }
    setUploading(true);
    try {
      const r = await uploadImage<{ key: string }>(uploadPath, asset);
      onChange({ key: r.key, uri: asset.uri });
    } catch (e) {
      notifyError(e);
    } finally {
      setUploading(false);
    }
  }
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label} *</T>
      {value ? (
        <Image
          source={{ uri: value.uri }}
          style={{ width: 120, height: 120, borderRadius: radius.md }}
          contentFit="cover"
        />
      ) : null}
      <Button
        title={
          value ? 'Chọn ảnh khác' : `Chọn ảnh (JPG, PNG, WebP; tối đa ${LIMITS.receiptMaxMb} MB)`
        }
        icon="image-outline"
        variant="secondary"
        small
        loading={uploading}
        onPress={() => void pick()}
      />
    </View>
  );
}
