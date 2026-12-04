/**
 * Phân loại, giá và tồn của form sản phẩm (CAT-02, CAT-03), port từ apps/web/src/pages/seller/product-variants.tsx:
 * tối đa 2 nhóm phân loại, mỗi nhóm vài lựa chọn; bảng biến thể là tích Đề-các các lựa chọn, seller bỏ được tổ hợp
 * không bán. Biến thể đã có đổi tồn bằng "Điều chỉnh tồn", không sửa trực tiếp.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Button, Field, Img, Ionicons, notify, Row, T } from '@/components/ui';
import type { SellerProduct, SellerVariant } from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { colors, radius, space } from '@/theme';
import { pickProductImage } from './product-images';
import { NumberField } from './ui';

// ---------- Kiểu và hàm của bảng biến thể ----------

export interface OptionValue {
  key: string;
  label: string;
  /** Chỉ nhóm 1: ảnh riêng của lựa chọn (ảnh theo màu) */
  image: string | null;
}
export interface OptionGroup {
  key: string;
  name: string;
  values: OptionValue[];
}
export interface RowValues {
  price: number | null;
  originalPrice: number | null;
  /** Chỉ biến thể mới: tồn ban đầu */
  stock: number | null;
}
export interface RowSpec {
  key: string;
  v1: OptionValue | null;
  v2: OptionValue | null;
}
/** Lỗi theo ô: name, rows.{key}.price, group.0.name, value.{key}, image.{key}, spec.{id}.value... */
export type Errors = Record<string, string | undefined>;

/** Dòng của sản phẩm không phân loại */
export const SINGLE = 'single';
export const emptyRow = (): RowValues => ({ price: null, originalPrice: null, stock: null });
export const newKey = () => `k${Math.random().toString(36).slice(2, 9)}`;
const rowKey = (k1: string, k2: string | null) => `${k1}_${k2 ?? 'x'}`;
const newValue = (): OptionValue => ({ key: newKey(), label: '', image: null });

/** Các dòng biến thể = tích Đề-các các lựa chọn, trừ tổ hợp seller đã bỏ */
export function buildRows(groups: OptionGroup[], removed: string[]): RowSpec[] {
  const g1 = groups[0]?.values ?? [];
  const g2 = groups[1]?.values ?? [];
  const rows: RowSpec[] = g1.flatMap((a) =>
    g2.length
      ? g2.map((b): RowSpec => ({ key: rowKey(a.key, b.key), v1: a, v2: b }))
      : [{ key: rowKey(a.key, null), v1: a, v2: null }],
  );
  return rows.filter((r) => !removed.includes(r.key));
}

/** Kiểm giá / giá gốc / tồn của một dòng (giống rowRules ở web) */
export function checkRow(v: RowValues, isNew: boolean): Partial<Record<keyof RowValues, string>> {
  const L = PRODUCT_LIMITS;
  const e: Partial<Record<keyof RowValues, string>> = {};
  if (v.price === null) e.price = 'Vui lòng nhập giá.';
  else if (v.price < L.priceMin || v.price > L.priceMax)
    e.price = `Giá từ ${formatMoney(L.priceMin)} đến ${formatMoney(L.priceMax)}.`;
  if (v.originalPrice !== null) {
    if (v.price !== null && v.originalPrice <= v.price)
      e.originalPrice = 'Giá gốc phải lớn hơn giá bán.';
    else if (v.originalPrice > L.priceMax)
      e.originalPrice = `Giá gốc tối đa ${formatMoney(L.priceMax)}.`;
  }
  if (isNew) {
    if (v.stock === null) e.stock = 'Vui lòng nhập tồn kho.';
    else if (v.stock > L.stockMax) e.stock = `Tồn tối đa ${formatNumber(L.stockMax)}.`;
  }
  return e;
}

export interface VariantInitial {
  rows: Record<string, RowValues>;
  hasVariants: boolean;
  groups: OptionGroup[];
  removed: string[];
  /** rowKey → id biến thể đã có */
  existing: Record<string, string>;
}

/** Bảng biến thể ban đầu từ sản phẩm đã có (hoặc trống khi tạo mới) */
export function variantsFrom(p?: SellerProduct): VariantInitial {
  if (!p)
    return {
      rows: { [SINGLE]: emptyRow() },
      hasVariants: false,
      groups: [],
      removed: [],
      existing: {},
    };
  const rows: Record<string, RowValues> = {};
  const existing: Record<string, string> = {};
  const groups: OptionGroup[] = [];
  const valueImage = (label: string) => p.images.find((i) => i.option1Value === label)?.url ?? null;
  const distinct = (pick: (v: SellerVariant) => string | null) => [
    ...new Set(p.variants.map(pick).filter((x): x is string => !!x)),
  ];
  if (p.option1Name) {
    groups.push({
      key: newKey(),
      name: p.option1Name,
      values: distinct((v) => v.option1Value).map((label) => ({
        key: newKey(),
        label,
        image: valueImage(label),
      })),
    });
    if (p.option2Name) {
      groups.push({
        key: newKey(),
        name: p.option2Name,
        values: distinct((v) => v.option2Value).map((label) => ({
          key: newKey(),
          label,
          image: null,
        })),
      });
    }
    for (const v of p.variants) {
      const k1 = groups[0]!.values.find((x) => x.label === v.option1Value)!.key;
      const k2 = groups[1]?.values.find((x) => x.label === v.option2Value)?.key ?? null;
      const key = rowKey(k1, k2);
      rows[key] = { price: v.price, originalPrice: v.originalPrice, stock: null };
      existing[key] = v.id;
    }
  } else if (p.variants[0]) {
    const v = p.variants[0];
    rows[SINGLE] = { price: v.price, originalPrice: v.originalPrice, stock: null };
    existing[SINGLE] = v.id;
  }
  rows[SINGLE] ??= emptyRow();
  const removed = buildRows(groups, [])
    .map((r) => r.key)
    .filter((k) => !existing[k]);
  return { rows, hasVariants: !!p.option1Name, groups, removed, existing };
}

/** Trạng thái và thao tác của phần phân loại; `clear` xóa lỗi của các ô vừa sửa */
export function useVariants(init: VariantInitial, clear: (...keys: string[]) => void) {
  const [rowValues, setRowValues] = useState(init.rows);
  const [hasVariants, setHasVariants] = useState(init.hasVariants);
  const [groups, setGroups] = useState(init.groups);
  const [removed, setRemoved] = useState(init.removed);
  const [existing, setExisting] = useState(init.existing);

  const rows = hasVariants ? buildRows(groups, removed) : [];
  const getRow = (key: string) => rowValues[key] ?? emptyRow();
  const setRow = (key: string, patch: Partial<RowValues>) => {
    setRowValues((r) => ({ ...r, [key]: { ...(r[key] ?? emptyRow()), ...patch } }));
    clear(...Object.keys(patch).map((f) => `rows.${key}.${f}`));
  };
  const updateGroup = (gi: number, fn: (g: OptionGroup) => OptionGroup) =>
    setGroups((gs) => gs.map((g, i) => (i === gi ? fn(g) : g)));

  /** Chép giá/tồn và mã biến thể đã có từ dòng cũ sang dòng mới (khi thêm/bớt nhóm 2) */
  function remap(pairs: Array<[from: string, to: string]>) {
    const ex = { ...existing };
    const rv = { ...rowValues };
    for (const [from, to] of pairs) {
      if (rv[from]) rv[to] = { ...rv[from]! };
      if (ex[from]) {
        ex[to] = ex[from]!;
        delete ex[from];
      }
    }
    setRowValues(rv);
    setExisting(ex);
  }

  function toggleVariants(on: boolean) {
    setHasVariants(on);
    clear('variants');
    if (on && groups.length === 0) setGroups([{ key: newKey(), name: '', values: [newValue()] }]);
  }

  function addGroup() {
    if (groups.length === 0) {
      setGroups([{ key: newKey(), name: '', values: [newValue()] }]);
      return;
    }
    const first = newValue();
    remap(groups[0]!.values.map((a) => [rowKey(a.key, null), rowKey(a.key, first.key)]));
    setGroups((gs) => [...gs, { key: newKey(), name: '', values: [first] }]);
  }

  function removeGroup(gi: number) {
    clear(`group.${gi}.name`, 'group.1.name');
    if (groups.length === 1) {
      const firstRow = rows[0];
      if (firstRow && !existing[SINGLE]) remap([[firstRow.key, SINGLE]]);
      setGroups([]);
      setHasVariants(false);
      setRemoved([]);
      return;
    }
    const [g1, g2] = groups as [OptionGroup, OptionGroup];
    if (gi === 1) {
      const b = g2.values[0]!;
      remap(g1.values.map((a) => [rowKey(a.key, b.key), rowKey(a.key, null)]));
      setGroups([g1]);
    } else {
      const a = g1.values[0]!;
      remap(g2.values.map((b) => [rowKey(a.key, b.key), rowKey(b.key, null)]));
      setGroups([g2]);
    }
    setRemoved([]);
  }

  function applyAll(bulk: RowValues) {
    setRowValues((rv) => {
      const next = { ...rv };
      for (const r of rows) {
        const cur = next[r.key] ?? emptyRow();
        next[r.key] = {
          price: bulk.price ?? cur.price,
          originalPrice: bulk.originalPrice ?? cur.originalPrice,
          stock: bulk.stock !== null && !existing[r.key] ? bulk.stock : cur.stock,
        };
      }
      return next;
    });
    notify(`Đã điền cho ${rows.length} biến thể.`);
  }

  return {
    rows,
    hasVariants,
    groups,
    removed,
    setRemoved,
    existing,
    getRow,
    setRow,
    updateGroup,
    toggleVariants,
    addGroup,
    removeGroup,
    applyAll,
  };
}

export type VariantState = ReturnType<typeof useVariants>;

/** Lỗi kiểm ở máy cho phần phân loại và giá (ghi vào `e`) */
export function validateVariants(v: VariantState, e: Errors) {
  if (v.hasVariants) {
    v.groups.forEach((g, gi) => {
      if (!g.name.trim()) e[`group.${gi}.name`] = 'Vui lòng nhập tên nhóm phân loại.';
      const seen = new Set<string>();
      g.values.forEach((val) => {
        const l = val.label.trim().toLowerCase();
        if (!l) e[`value.${val.key}`] = 'Vui lòng nhập lựa chọn.';
        else if (seen.has(l)) e[`value.${val.key}`] = 'Lựa chọn bị trùng trong nhóm.';
        seen.add(l);
      });
    });
    const [g1, g2] = v.groups;
    if (g1 && g2 && g1.name.trim() && g1.name.trim().toLowerCase() === g2.name.trim().toLowerCase())
      e['group.1.name'] = 'Hai nhóm phân loại phải khác tên.';
    if (v.groups.length === 0 || v.rows.length === 0) e.variants = 'Cần ít nhất 1 biến thể.';
  }
  const keys = v.hasVariants ? v.rows.map((r) => r.key) : [SINGLE];
  for (const k of keys) {
    const re = checkRow(v.getRow(k), !v.existing[k]);
    for (const [f, msg] of Object.entries(re)) e[`rows.${k}.${f}`] = msg;
  }
}

// ---------- Giao diện ----------

/** Khối "Phân loại, giá và tồn kho": bật phân loại, nhóm và lựa chọn, điền nhanh, ô giá/tồn từng biến thể */
export function VariantSection({
  v,
  errors,
  clear,
  liveVariants,
  onStock,
  setUploading,
}: {
  v: VariantState;
  errors: Errors;
  clear: (...keys: string[]) => void;
  /** Tồn, lượng đang giữ mới nhất của biến thể đã có */
  liveVariants: Map<string, SellerVariant>;
  /** Mở bảng điều chỉnh tồn của một biến thể đã có */
  onStock: (variantId: string) => void;
  setUploading: (busy: boolean) => void;
}) {
  const [bulk, setBulk] = useState<RowValues>(emptyRow());
  const removedRows = v.hasVariants
    ? buildRows(v.groups, []).filter((r) => v.removed.includes(r.key))
    : [];

  async function pickValueImage(gi: number, valueKey: string) {
    const url = await pickProductImage(setUploading);
    if (!url) return;
    v.updateGroup(gi, (g) => ({
      ...g,
      values: g.values.map((x) => (x.key === valueKey ? { ...x, image: url } : x)),
    }));
    clear(`image.${valueKey}`);
  }

  const rowEditor = (key: string, title?: string, onRemove?: () => void) => {
    const id = v.existing[key];
    return (
      <VariantRowEditor
        key={key}
        title={title}
        value={v.getRow(key)}
        onChange={(patch) => v.setRow(key, patch)}
        errors={errors}
        rowKey={key}
        liveVariant={id ? liveVariants.get(id) : undefined}
        onStock={id ? () => onStock(id) : undefined}
        onRemove={onRemove}
      />
    );
  };

  return (
    <>
      <Row between>
        <View style={{ flex: 1 }}>
          <T bold>Sản phẩm có phân loại</T>
          <T variant="caption">
            Ví dụ màu sắc, dung lượng. Tối đa 2 nhóm, mỗi nhóm {PRODUCT_LIMITS.maxOptions} lựa chọn.
          </T>
        </View>
        <Button
          small
          title={v.hasVariants ? 'Đang bật' : 'Bật'}
          variant={v.hasVariants ? 'primary' : 'secondary'}
          onPress={() => v.toggleVariants(!v.hasVariants)}
        />
      </Row>
      {errors.variants ? <T color={colors.danger}>{errors.variants}</T> : null}

      {!v.hasVariants ? (
        rowEditor(SINGLE)
      ) : (
        <View style={{ gap: space.md }}>
          {v.groups.map((g, gi) => (
            <View
              key={g.key}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.md,
                padding: 10,
                gap: space.sm,
              }}
            >
              <Row between>
                <T variant="label">Nhóm phân loại {gi + 1}</T>
                <Button
                  small
                  variant="ghost"
                  title="Xóa nhóm"
                  icon="trash-outline"
                  onPress={() => v.removeGroup(gi)}
                />
              </Row>
              <Field
                value={g.name}
                maxLength={PRODUCT_LIMITS.optionMax}
                placeholder={gi === 0 ? 'Ví dụ: Màu sắc' : 'Ví dụ: Dung lượng'}
                onChangeText={(t) => {
                  v.updateGroup(gi, (x) => ({ ...x, name: t }));
                  clear(`group.${gi}.name`);
                }}
                error={errors[`group.${gi}.name`]}
              />
              {g.values.map((val) => (
                <View key={val.key} style={{ gap: 4 }}>
                  <Row gap={space.sm}>
                    {gi === 0 ? (
                      <Pressable onPress={() => void pickValueImage(gi, val.key)}>
                        {val.image ? (
                          <Img
                            uri={val.image}
                            size={44}
                            contentFit="contain"
                            style={{
                              borderRadius: radius.sm,
                              borderWidth: 1,
                              borderColor: colors.border,
                            }}
                          />
                        ) : (
                          <View
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: radius.sm,
                              borderWidth: 1,
                              borderStyle: 'dashed',
                              borderColor: colors.faint,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="image-outline" size={18} color={colors.muted} />
                          </View>
                        )}
                      </Pressable>
                    ) : null}
                    <View style={{ flex: 1 }}>
                      <Field
                        value={val.label}
                        maxLength={PRODUCT_LIMITS.optionMax}
                        placeholder="Nhập lựa chọn"
                        onChangeText={(t) => {
                          v.updateGroup(gi, (x) => ({
                            ...x,
                            values: x.values.map((y) =>
                              y.key === val.key ? { ...y, label: t } : y,
                            ),
                          }));
                          clear(`value.${val.key}`);
                        }}
                        error={errors[`value.${val.key}`] ?? errors[`image.${val.key}`]}
                      />
                    </View>
                    {g.values.length > 1 ? (
                      <Pressable
                        hitSlop={6}
                        onPress={() => {
                          v.updateGroup(gi, (x) => ({
                            ...x,
                            values: x.values.filter((y) => y.key !== val.key),
                          }));
                          clear(`value.${val.key}`, `image.${val.key}`);
                        }}
                      >
                        <Ionicons name="close" size={20} color={colors.muted} />
                      </Pressable>
                    ) : null}
                  </Row>
                  {gi === 0 && val.image ? (
                    <Pressable
                      onPress={() =>
                        v.updateGroup(gi, (x) => ({
                          ...x,
                          values: x.values.map((y) =>
                            y.key === val.key ? { ...y, image: null } : y,
                          ),
                        }))
                      }
                    >
                      <T variant="caption" color={colors.danger}>
                        Bỏ ảnh của lựa chọn này
                      </T>
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {g.values.length < PRODUCT_LIMITS.maxOptions ? (
                <Button
                  small
                  variant="outline"
                  icon="add"
                  title="Thêm lựa chọn"
                  onPress={() =>
                    v.updateGroup(gi, (x) => ({ ...x, values: [...x.values, newValue()] }))
                  }
                />
              ) : null}
              {gi === 0 ? (
                <T variant="caption">
                  Bấm ô ảnh để thêm ảnh riêng cho từng lựa chọn (ví dụ ảnh theo màu).
                </T>
              ) : null}
            </View>
          ))}
          {v.groups.length < PRODUCT_LIMITS.maxGroups ? (
            <Button variant="outline" icon="add" title="Thêm nhóm phân loại" onPress={v.addGroup} />
          ) : null}

          {v.rows.length > 1 ? (
            <View
              style={{
                backgroundColor: colors.bg,
                borderRadius: radius.md,
                padding: 10,
                gap: space.sm,
              }}
            >
              <T variant="label">Điền nhanh cho tất cả biến thể</T>
              <Row gap={space.sm}>
                <View style={{ flex: 1 }}>
                  <NumberField
                    placeholder="Giá"
                    value={bulk.price}
                    onChange={(x) => setBulk((b) => ({ ...b, price: x }))}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <NumberField
                    placeholder="Giá gốc"
                    value={bulk.originalPrice}
                    onChange={(x) => setBulk((b) => ({ ...b, originalPrice: x }))}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <NumberField
                    placeholder="Tồn"
                    maxDigits={6}
                    value={bulk.stock}
                    onChange={(x) => setBulk((b) => ({ ...b, stock: x }))}
                  />
                </View>
              </Row>
              <Button small title="Áp dụng cho tất cả" onPress={() => v.applyAll(bulk)} />
            </View>
          ) : null}

          {v.rows.map((r) =>
            rowEditor(
              r.key,
              [r.v1?.label.trim() || '(chưa đặt)', r.v2 ? r.v2.label.trim() || '(chưa đặt)' : null]
                .filter(Boolean)
                .join(' / '),
              v.rows.length > 1 ? () => v.setRemoved((x) => [...x, r.key]) : undefined,
            ),
          )}
          {removedRows.length ? (
            <View style={{ gap: 6 }}>
              <T variant="caption">Tổ hợp đã bỏ (không bán):</T>
              <Row wrap gap={6}>
                {removedRows.map((r) => (
                  <Button
                    key={r.key}
                    small
                    variant="secondary"
                    icon="refresh"
                    title={`Khôi phục ${[r.v1?.label, r.v2?.label].filter(Boolean).join(' / ')}`}
                    onPress={() => {
                      v.setRemoved((x) => x.filter((k) => k !== r.key));
                      clear('variants');
                    }}
                  />
                ))}
              </Row>
            </View>
          ) : null}
        </View>
      )}
    </>
  );
}

/** Ô giá / giá gốc / tồn của một biến thể (hoặc sản phẩm không phân loại) */
function VariantRowEditor({
  title,
  value,
  onChange,
  errors,
  rowKey: key,
  liveVariant,
  onStock,
  onRemove,
}: {
  title?: string;
  value: RowValues;
  onChange: (patch: Partial<RowValues>) => void;
  errors: Errors;
  rowKey: string;
  liveVariant?: SellerVariant;
  onStock?: () => void;
  onRemove?: () => void;
}) {
  return (
    <View
      style={{
        borderWidth: title ? 1 : 0,
        borderColor: colors.border,
        borderRadius: radius.md,
        padding: title ? 10 : 0,
        gap: space.sm,
      }}
    >
      {title ? (
        <Row between>
          <T bold style={{ flex: 1 }} numberOfLines={1}>
            {title}
          </T>
          {liveVariant ? null : <Badge label="Mới" tone="info" />}
          {onRemove ? (
            <Pressable onPress={onRemove} hitSlop={6} style={{ marginLeft: space.sm }}>
              <Ionicons name="trash-outline" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </Row>
      ) : null}
      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <NumberField
            label="Giá bán *"
            suffix="đ"
            value={value.price}
            onChange={(x) => onChange({ price: x })}
            error={errors[`rows.${key}.price`]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <NumberField
            label="Giá gốc"
            suffix="đ"
            value={value.originalPrice}
            onChange={(x) => onChange({ originalPrice: x })}
            error={errors[`rows.${key}.originalPrice`]}
          />
        </View>
      </Row>
      {liveVariant || onStock ? (
        <Row between>
          <T variant="caption">
            {liveVariant
              ? `Tồn ${liveVariant.stock} · Đang giữ ${liveVariant.reserved} · Còn bán ${liveVariant.available}`
              : 'Biến thể đã có'}
          </T>
          {onStock ? (
            <Button
              small
              variant="outline"
              icon="cube-outline"
              title="Điều chỉnh tồn"
              onPress={onStock}
            />
          ) : null}
        </Row>
      ) : (
        <NumberField
          label="Tồn kho ban đầu *"
          maxDigits={6}
          value={value.stock}
          onChange={(x) => onChange({ stock: x })}
          error={errors[`rows.${key}.stock`]}
        />
      )}
    </View>
  );
}
