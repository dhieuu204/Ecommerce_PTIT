/**
 * Chọn sản phẩm của shop mình, như SellerProductPicker của web (components/console/entity-picker.tsx): tìm theo tên
 * (từ 2 ký tự), thêm, xếp lên xuống, bỏ. Dùng ở khối "Tự chọn" của trang shop và nhóm hàng (SHP-08).
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Field, IconButton, Img, Row, T } from '@/components/ui';
import { useDebounced } from '@/hooks/use-debounced';
import { API, api } from '@/lib/api';
import type { SellerProduct, SellerProductRow } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import type { Page } from '@/lib/types';
import { colors, radius, space } from '@/theme';

export type KnownProduct = { id: string; name: string; image: string | null };

export function SellerProductPicker({
  ids,
  onChange,
  max,
  known = [],
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
  /** Sản phẩm đã có sẵn tên và ảnh, không phải tải lại từng cái */
  known?: KnownProduct[];
}) {
  const [query, setQuery] = useState('');
  const [seen, setSeen] = useState<Record<string, KnownProduct>>({});
  const q = useDebounced(query.trim(), 300);
  const params = { q, pageSize: 20 };
  const found = useQuery({
    queryKey: ['seller', 'product-picker', params],
    queryFn: () =>
      api<Page<SellerProductRow>>(`${API.market}/shops/me/products`, { query: params }),
    enabled: q.length >= 2,
  });
  const have: Record<string, KnownProduct> = {
    ...seen,
    ...Object.fromEntries(known.map((k) => [k.id, k])),
  };
  const missing = ids.filter((id) => !have[id]);
  const loaded = useQueries({
    queries: missing.map((id) => ({
      queryKey: ['seller', 'product', id, 'brief'],
      queryFn: () => api<SellerProduct>(`${API.market}/shops/me/products/${id}`),
    })),
  });
  const brief = (id: string): { gone: boolean; data: KnownProduct | null } => {
    if (have[id]) return { gone: false, data: have[id] };
    const r = loaded[missing.indexOf(id)];
    return {
      gone: !!r?.isError,
      data: r?.data ? { id, name: r.data.name, image: r.data.images[0]?.url ?? null } : null,
    };
  };
  const move = (i: number, by: -1 | 1) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  const add = (p: SellerProductRow) => {
    setSeen((s) => ({ ...s, [p.id]: { id: p.id, name: p.name, image: p.image } }));
    onChange([...ids, p.id]);
  };
  const results = (found.data?.items ?? []).filter((p) => !ids.includes(p.id));

  return (
    <View style={{ gap: space.sm }}>
      {ids.map((id, i) => {
        const b = brief(id);
        return (
          <Row key={id} gap={space.sm}>
            <Img uri={b.data?.image} size={40} style={{ borderRadius: radius.sm }} />
            <T style={{ flex: 1 }} numberOfLines={2} color={b.gone ? colors.danger : colors.text}>
              {b.gone ? 'Sản phẩm không còn, sẽ không hiện' : (b.data?.name ?? 'Đang tải…')}
            </T>
            {max > 1 ? (
              <>
                <IconButton
                  name="arrow-up"
                  size={18}
                  accessibilityLabel="Đưa lên"
                  onPress={i === 0 ? undefined : () => move(i, -1)}
                  color={i === 0 ? colors.faint : colors.text}
                />
                <IconButton
                  name="arrow-down"
                  size={18}
                  accessibilityLabel="Đưa xuống"
                  onPress={i === ids.length - 1 ? undefined : () => move(i, 1)}
                  color={i === ids.length - 1 ? colors.faint : colors.text}
                />
              </>
            ) : null}
            <IconButton
              name="close"
              size={18}
              color={colors.danger}
              accessibilityLabel="Bỏ"
              onPress={() => onChange(ids.filter((x) => x !== id))}
            />
          </Row>
        );
      })}
      {ids.length < max ? (
        <>
          <Field
            placeholder="Tìm sản phẩm của shop để thêm"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
          {found.isFetching || q !== query.trim() ? (
            <ActivityIndicator color={colors.primary} />
          ) : null}
          {results.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => add(p)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.md,
                padding: 6,
              }}
            >
              <Img uri={p.image} size={36} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{p.name}</T>
                <T variant="caption">
                  {formatMoney(p.minPrice)}
                  {p.status === 'ACTIVE' ? '' : ' · đang không bán'}
                </T>
              </View>
              <T bold color={colors.primary}>
                + Thêm
              </T>
            </Pressable>
          ))}
        </>
      ) : null}
      <T variant="caption">
        Đã chọn {ids.length}/{max}
      </T>
    </View>
  );
}
