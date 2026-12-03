/**
 * Khối giao diện dùng chung của khu quản trị: danh sách có tab/tìm kiếm/tải thêm, bảng nhập lý do,
 * ô nhập tiền, xem ảnh cần đăng nhập.
 */
import type { QueryKey } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  notifyError,
  Row,
  Sheet,
  T,
  Tabs,
  type IconName,
} from '@/components/ui';
import { api, buildUrl, fileField, getAccessToken, type RequestOptions } from '@/lib/api';
import { formatMoney as formatMoneyVnd, formatNumber } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors, space } from '@/theme';

/** Trì hoãn giá trị (ô tìm kiếm): gõ xong 400ms mới tìm */
export function useDebounced<V>(value: V, ms = 400): V {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={keyOf}
          renderItem={({ item }) => renderItem(item)}
          contentContainerStyle={{ padding: space.md, gap: space.sm, flexGrow: 1 }}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching && !list.isFetchingNextPage}
              onRefresh={() => void list.refetch()}
              colors={[colors.primary]}
            />
          }
          ListHeaderComponent={
            list.total > 0 ? <T variant="caption">{formatNumber(list.total)} kết quả</T> : undefined
          }
          ListEmptyComponent={<EmptyState icon={emptyIcon} title={emptyTitle} description={emptyText} />}
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
        />
      )}
    </View>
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
    <View style={{ backgroundColor: colors.card, paddingHorizontal: space.md, paddingTop: space.sm }}>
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
    <View style={{ backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: space.sm }}>
      <Row wrap gap={6}>
        {options.map((o) => (
          <Chip key={o.value} label={o.label} active={o.value === value} onPress={() => onChange(o.value)} />
        ))}
      </Row>
    </View>
  );
}

export { Tabs };

/**
 * Bảng quyết định có ô lý do: dùng cho duyệt/từ chối, đình chỉ, khóa tài khoản...
 * `quick`: lý do hay dùng, bấm để điền sẵn.
 */
export function ReasonSheet({
  visible,
  title,
  description,
  label = 'Lý do',
  required,
  placeholder,
  okText = 'Xác nhận',
  danger,
  max = 500,
  min = 0,
  quick,
  loading,
  error,
  onSubmit,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  description?: string;
  label?: string;
  required?: boolean;
  placeholder?: string;
  okText?: string;
  danger?: boolean;
  max?: number;
  /** Độ dài tối thiểu khi có nhập (ví dụ lý do đình chỉ 5–500 ký tự) */
  min?: number;
  quick?: string[];
  loading?: boolean;
  error?: string | null;
  onSubmit: (reason: string) => void;
  onClose: () => void;
  /** Ô nhập thêm (số tiền, lựa chọn...) đặt trên ô lý do */
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setReason('');
      setLocal(null);
    }
  }, [visible]);
  const submit = () => {
    const text = reason.trim();
    if (required && !text) return setLocal(`Vui lòng nhập ${label.toLowerCase()}.`);
    if (text.length > max || (min > 0 && (required || text) && text.length < min))
      return setLocal(min ? `${label} dài từ ${min} đến ${max} ký tự.` : `${label} tối đa ${max} ký tự.`);
    onSubmit(text);
  };
  return (
    <Sheet
      visible={visible}
      onClose={() => !loading && onClose()}
      title={title}
      footer={
        <Button title={okText} variant={danger ? 'danger' : 'primary'} loading={loading} onPress={submit} />
      }
    >
      <View style={{ gap: space.sm }}>
        {description ? <T muted>{description}</T> : null}
        {children}
        <Field
          label={required ? `${label} *` : `${label} (không bắt buộc)`}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            setLocal(null);
          }}
          placeholder={placeholder}
          multiline
          error={local ?? error ?? undefined}
          hint={`${reason.length}/${max}`}
        />
        {quick?.length ? (
          <Row wrap gap={6}>
            {quick.map((q) => (
              <Chip
                key={q}
                label={q}
                onPress={() => setReason((cur) => (cur.trim() ? `${cur.trim()}. ${q}` : q))}
              />
            ))}
          </Row>
        ) : null}
      </View>
    </Sheet>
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
 * Ảnh trong bucket riêng tư (biên lai, minh chứng): tải kèm vé đăng nhập (header Authorization),
 * giống apiBlob của web.
 */
export function PrivateImage({ path, size = 160 }: { path: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const token = getAccessToken();
  const source = { uri: buildUrl(path), headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  return (
    <>
      <Pressable onPress={() => setOpen(true)}>
        <Image
          source={source}
          style={{ width: size, height: size, borderRadius: 8, backgroundColor: '#F3F4F6' }}
          contentFit="cover"
        />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Ảnh">
        <Image source={source} style={{ width: '100%', aspectRatio: 0.75 }} contentFit="contain" />
      </Sheet>
    </>
  );
}

/** Thanh tab trạng thái đặt trong `header` của AdminList */
export function StatusTabs<V extends string>(props: {
  value: V;
  options: Array<{ value: V; label: string; count?: number }>;
  onChange: (v: V) => void;
}) {
  return <Tabs {...props} />;
}

/** Đếm ngược tới một mốc (hạn duyệt, hạn xử lý): "1:05:09" hoặc "04:59"; hết hạn thì null */
export function useCountdown(iso: string | null | undefined): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const left = Math.floor((new Date(iso).getTime() - now) / 1000);
  if (left <= 0) return null;
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Dòng tiền: nhãn bên trái, số tiền bên phải */
export function MoneyRow({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <Row between>
      <T muted={!strong} bold={strong}>
        {label}
      </T>
      <T bold={strong} color={strong ? colors.primary : undefined}>
        {formatMoneyVnd(value)}
      </T>
    </Row>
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
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', fileField(asset));
      const r = await api<{ key: string }>(uploadPath, { method: 'POST', formData: form });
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
        <Image source={{ uri: value.uri }} style={{ width: 120, height: 120, borderRadius: 8 }} contentFit="cover" />
      ) : null}
      <Button
        title={value ? 'Chọn ảnh khác' : 'Chọn ảnh (JPG, PNG, WebP; tối đa 5 MB)'}
        icon="image-outline"
        variant="secondary"
        small
        loading={uploading}
        onPress={() => void pick()}
      />
    </View>
  );
}
