/**
 * Thanh sắp xếp và bộ lọc (khoảng giá, sao) của trang danh mục, tìm kiếm, trang shop.
 * Giống apps/web/src/components/catalog/browse-parts.tsx (CatalogToolbar).
 */
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Button, Chip, Field, Ionicons, Row, Sheet, T } from '@/components/ui';
import type { ProductSort } from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { PRICE_PRESETS, SORT_LABELS } from './catalog';

export interface BrowseFilter {
  sort: ProductSort;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
}

const toInt = (s: string) => {
  const digits = s.replace(/\D/g, '');
  return digits ? Number(digits) : undefined;
};

export function BrowseToolbar({
  value,
  sorts,
  onChange,
  total,
}: {
  value: BrowseFilter;
  sorts: ProductSort[];
  onChange: (next: BrowseFilter) => void;
  total?: number;
}) {
  const [open, setOpen] = useState(false);
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [rating, setRating] = useState<number | undefined>(undefined);
  const filtered =
    value.minPrice !== undefined || value.maxPrice !== undefined || value.minRating !== undefined;

  const openSheet = () => {
    setMin(value.minPrice !== undefined ? formatNumber(value.minPrice) : '');
    setMax(value.maxPrice !== undefined ? formatNumber(value.maxPrice) : '');
    setRating(value.minRating);
    setOpen(true);
  };
  const minN = toInt(min);
  const maxN = toInt(max);
  const invalid = minN !== undefined && maxN !== undefined && minN > maxN;

  return (
    <View style={{ gap: space.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {sorts.map((s) => (
          <Chip
            key={s}
            label={SORT_LABELS[s]}
            active={value.sort === s}
            onPress={() => onChange({ ...value, sort: s })}
          />
        ))}
      </ScrollView>
      <Row between>
        <T variant="caption">{total !== undefined ? `${formatNumber(total)} sản phẩm` : ' '}</T>
        <Pressable onPress={openSheet} hitSlop={6}>
          <Row gap={4}>
            <Ionicons
              name="funnel-outline"
              size={16}
              color={filtered ? colors.primary : colors.muted}
            />
            <T color={filtered ? colors.primary : colors.text}>
              Lọc{filtered ? ' (đang lọc)' : ''}
            </T>
          </Row>
        </Pressable>
      </Row>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Bộ lọc"
        footer={
          <Row>
            <Button
              title="Bỏ lọc"
              variant="secondary"
              flex
              onPress={() => {
                onChange({ sort: value.sort });
                setOpen(false);
              }}
            />
            <Button
              title="Áp dụng"
              flex
              disabled={invalid}
              onPress={() => {
                onChange({ sort: value.sort, minPrice: minN, maxPrice: maxN, minRating: rating });
                setOpen(false);
              }}
            />
          </Row>
        }
      >
        <View style={{ gap: space.md }}>
          <T variant="label">Khoảng giá</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {PRICE_PRESETS.map((p) => (
              <Chip
                key={p.label}
                label={p.label}
                active={minN === p.min && maxN === p.max}
                onPress={() => {
                  setMin(p.min !== undefined ? formatNumber(p.min) : '');
                  setMax(p.max !== undefined ? formatNumber(p.max) : '');
                }}
              />
            ))}
          </View>
          <Row>
            <Field
              style={{ flex: 1 }}
              placeholder="Từ (đ)"
              keyboardType="number-pad"
              value={min}
              onChangeText={(t) => setMin(toInt(t) !== undefined ? formatNumber(toInt(t)!) : '')}
            />
            <T muted>–</T>
            <Field
              style={{ flex: 1 }}
              placeholder="Đến (đ)"
              keyboardType="number-pad"
              value={max}
              onChangeText={(t) => setMax(toInt(t) !== undefined ? formatNumber(toInt(t)!) : '')}
            />
          </Row>
          {invalid ? (
            <T variant="caption" color={colors.danger}>
              Giá từ phải nhỏ hơn giá đến.
            </T>
          ) : minN !== undefined || maxN !== undefined ? (
            <T variant="caption">
              {minN !== undefined ? `Từ ${formatMoney(minN)} ` : ''}
              {maxN !== undefined ? `đến ${formatMoney(maxN)}` : ''}
            </T>
          ) : null}
          <T variant="label">Đánh giá</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[5, 4, 3].map((r) => (
              <Chip
                key={r}
                label={r === 5 ? '5 sao' : `Từ ${r} sao`}
                active={rating === r}
                onPress={() => setRating(rating === r ? undefined : r)}
              />
            ))}
          </View>
        </View>
      </Sheet>
    </View>
  );
}
