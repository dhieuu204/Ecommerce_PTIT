/**
 * Form thêm / sửa sản phẩm (CAT-02, CAT-03), port từ apps/web/src/pages/seller/product-form.tsx,
 * product-images.tsx, product-variants.tsx: ảnh, tên, danh mục, mô tả; phân loại (2 nhóm × 10 lựa chọn)
 * sinh bảng biến thể; khối lượng. Biến thể đã có đổi tồn bằng "Điều chỉnh tồn", không sửa trực tiếp.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  Badge,
  Button,
  Divider,
  Field,
  Img,
  Ionicons,
  notify,
  notifyError,
  Row,
  Section,
  SelectField,
  T,
} from '@/components/ui';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, ApiError, api } from '@/lib/api';
import type { ProductInput, SellerProduct, SellerVariant } from '@/lib/catalog-types';
import { formatMoney, formatNumber } from '@/lib/format';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { colors, radius } from '@/theme';
import {
  checkImage,
  NumberField,
  pickImages,
  productPath,
  ProductStatusBadge,
  SELLER_PRODUCTS_KEY,
  sellerProductKey,
  uploadError,
  uploadImage,
  useCategoryTree,
} from './shared';
import { StockAdjustSheet, StockHistoryList } from './stock';

// ---------- Kiểu và hàm của bảng biến thể ----------

interface OptionValue {
  key: string;
  label: string;
  /** Chỉ nhóm 1: ảnh riêng của lựa chọn (ảnh theo màu) */
  image: string | null;
}
interface OptionGroup {
  key: string;
  name: string;
  values: OptionValue[];
}
interface RowValues {
  price: number | null;
  originalPrice: number | null;
  /** Chỉ biến thể mới: tồn ban đầu */
  stock: number | null;
}
interface RowSpec {
  key: string;
  v1: OptionValue | null;
  v2: OptionValue | null;
}
type Errors = Record<string, string | undefined>;

const SINGLE = 'single';
const emptyRow = (): RowValues => ({ price: null, originalPrice: null, stock: null });
const newKey = () => `k${Math.random().toString(36).slice(2, 9)}`;
const rowKey = (k1: string, k2: string | null) => `${k1}_${k2 ?? 'x'}`;
const money = (n: number) => formatMoney(n);

/** Các dòng biến thể = tích Đề-các các lựa chọn, trừ tổ hợp seller đã bỏ */
function buildRows(groups: OptionGroup[], removed: string[]): RowSpec[] {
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
function checkRow(v: RowValues, isNew: boolean): Partial<Record<keyof RowValues, string>> {
  const L = PRODUCT_LIMITS;
  const e: Partial<Record<keyof RowValues, string>> = {};
  if (v.price === null) e.price = 'Vui lòng nhập giá.';
  else if (v.price < L.priceMin || v.price > L.priceMax)
    e.price = `Giá từ ${money(L.priceMin)} đến ${money(L.priceMax)}.`;
  if (v.originalPrice !== null) {
    if (v.price !== null && v.originalPrice <= v.price) e.originalPrice = 'Giá gốc phải lớn hơn giá bán.';
    else if (v.originalPrice > L.priceMax) e.originalPrice = `Giá gốc tối đa ${money(L.priceMax)}.`;
  }
  if (isNew) {
    if (v.stock === null) e.stock = 'Vui lòng nhập tồn kho.';
    else if (v.stock > L.stockMax) e.stock = `Tồn tối đa ${formatNumber(L.stockMax)}.`;
  }
  return e;
}

// ---------- Trạng thái ban đầu ----------

interface Initial {
  name: string;
  description: string;
  categoryId: string;
  weight: number | null;
  rows: Record<string, RowValues>;
  hasVariants: boolean;
  groups: OptionGroup[];
  images: string[];
  removed: string[];
  /** rowKey → id biến thể đã có */
  existing: Record<string, string>;
}

function initialFrom(p?: SellerProduct): Initial {
  if (!p) {
    return {
      name: '',
      description: '',
      categoryId: '',
      weight: null,
      rows: { [SINGLE]: emptyRow() },
      hasVariants: false,
      groups: [],
      images: [],
      removed: [],
      existing: {},
    };
  }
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
      values: distinct((v) => v.option1Value).map((label) => ({ key: newKey(), label, image: valueImage(label) })),
    });
    if (p.option2Name) {
      groups.push({
        key: newKey(),
        name: p.option2Name,
        values: distinct((v) => v.option2Value).map((label) => ({ key: newKey(), label, image: null })),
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
  return {
    name: p.name,
    description: p.description,
    categoryId: p.categoryId,
    weight: p.weight,
    rows,
    hasVariants: !!p.option1Name,
    groups,
    images: p.images.filter((i) => i.option1Value === null).map((i) => i.url),
    removed,
    existing,
  };
}

// ---------- Form ----------

export function ProductEditor({
  initialProduct,
  live,
  onSaved,
}: {
  initialProduct?: SellerProduct;
  /** Dữ liệu mới nhất (trạng thái, tồn) */
  live?: SellerProduct;
  onSaved?: (p: SellerProduct) => void;
}) {
  const isEdit = !!initialProduct;
  const queryClient = useQueryClient();
  const categories = useCategoryTree();
  const shop = useMyShop();
  const init = useMemo(() => initialFrom(initialProduct), [initialProduct]);

  const [name, setName] = useState(init.name);
  const [description, setDescription] = useState(init.description);
  const [categoryId, setCategoryId] = useState(init.categoryId);
  const [weight, setWeight] = useState<number | null>(init.weight);
  const [rowValues, setRowValues] = useState(init.rows);
  const [hasVariants, setHasVariants] = useState(init.hasVariants);
  const [groups, setGroups] = useState(init.groups);
  const [images, setImages] = useState(init.images);
  const [removed, setRemoved] = useState(init.removed);
  const [existing, setExisting] = useState(init.existing);
  const [errors, setErrors] = useState<Errors>({});
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulk, setBulk] = useState<RowValues>(emptyRow());
  const [stockVariant, setStockVariant] = useState<string | null>(null);

  const rows = hasVariants ? buildRows(groups, removed) : [];
  const liveVariants = useMemo(() => new Map((live?.variants ?? []).map((v) => [v.id, v])), [live]);

  const clear = (...keys: string[]) =>
    setErrors((e) => {
      const next = { ...e };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  const getRow = (key: string) => rowValues[key] ?? emptyRow();
  const setRow = (key: string, patch: Partial<RowValues>) => {
    setRowValues((r) => ({ ...r, [key]: { ...(r[key] ?? emptyRow()), ...patch } }));
    clear(...Object.keys(patch).map((f) => `rows.${key}.${f}`));
  };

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

  // ----- Nhóm phân loại -----
  const newValue = (): OptionValue => ({ key: newKey(), label: '', image: null });
  const updateGroup = (gi: number, fn: (g: OptionGroup) => OptionGroup) =>
    setGroups((gs) => gs.map((g, i) => (i === gi ? fn(g) : g)));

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

  function applyAll() {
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

  // ----- Ảnh -----
  async function addImages() {
    const room = PRODUCT_LIMITS.maxImages - images.length;
    if (room <= 0) {
      notify(`Tối đa ${PRODUCT_LIMITS.maxImages} ảnh.`);
      return;
    }
    const assets = await pickImages(room);
    if (!assets.length) return;
    setUploading(true);
    const added: string[] = [];
    for (const a of assets) {
      const err = checkImage(a, PRODUCT_LIMITS.imageMaxMb);
      if (err) {
        notify(err);
        continue;
      }
      try {
        const { url } = await uploadImage<{ url: string }>(`${API.market}/uploads/product-image`, a);
        added.push(url);
      } catch (e) {
        notify(uploadError(e));
      }
    }
    setImages((imgs) => [...imgs, ...added].slice(0, PRODUCT_LIMITS.maxImages));
    if (added.length) clear('images');
    setUploading(false);
  }

  async function pickValueImage(gi: number, valueKey: string) {
    const [a] = await pickImages(1);
    if (!a) return;
    const err = checkImage(a, PRODUCT_LIMITS.imageMaxMb);
    if (err) {
      notify(err);
      return;
    }
    setUploading(true);
    try {
      const { url } = await uploadImage<{ url: string }>(`${API.market}/uploads/product-image`, a);
      updateGroup(gi, (g) => ({ ...g, values: g.values.map((v) => (v.key === valueKey ? { ...v, image: url } : v)) }));
      clear(`image.${valueKey}`);
    } catch (e) {
      notify(uploadError(e));
    } finally {
      setUploading(false);
    }
  }

  // ----- Kiểm và lưu -----
  function validate(): Errors {
    const e: Errors = {};
    const n = name.trim().length;
    if (!n) e.name = 'Vui lòng nhập tên sản phẩm.';
    else if (n < PRODUCT_LIMITS.nameMin || n > PRODUCT_LIMITS.nameMax)
      e.name = `Tên sản phẩm từ ${PRODUCT_LIMITS.nameMin} đến ${PRODUCT_LIMITS.nameMax} ký tự.`;
    if (!categoryId) e.categoryId = 'Vui lòng chọn danh mục.';
    const d = description.trim().length;
    if (!d) e.description = 'Vui lòng nhập mô tả.';
    else if (d < PRODUCT_LIMITS.descriptionMin)
      e.description = `Mô tả ít nhất ${PRODUCT_LIMITS.descriptionMin} ký tự (đang có ${d}).`;
    else if (d > PRODUCT_LIMITS.descriptionMax) e.description = `Mô tả tối đa ${PRODUCT_LIMITS.descriptionMax} ký tự.`;
    if (weight === null) e.weight = 'Vui lòng nhập khối lượng.';
    else if (weight < 1 || weight > PRODUCT_LIMITS.weightMax)
      e.weight = `Khối lượng từ 1 đến ${formatNumber(PRODUCT_LIMITS.weightMax)} g.`;
    if (images.length === 0) e.images = 'Cần ít nhất 1 ảnh sản phẩm.';
    if (hasVariants) {
      groups.forEach((g, gi) => {
        if (!g.name.trim()) e[`group.${gi}.name`] = 'Vui lòng nhập tên nhóm phân loại.';
        const seen = new Set<string>();
        g.values.forEach((v) => {
          const l = v.label.trim().toLowerCase();
          if (!l) e[`value.${v.key}`] = 'Vui lòng nhập lựa chọn.';
          else if (seen.has(l)) e[`value.${v.key}`] = 'Lựa chọn bị trùng trong nhóm.';
          seen.add(l);
        });
      });
      if (
        groups.length === 2 &&
        groups[0]!.name.trim() &&
        groups[0]!.name.trim().toLowerCase() === groups[1]!.name.trim().toLowerCase()
      )
        e['group.1.name'] = 'Hai nhóm phân loại phải khác tên.';
      if (groups.length === 0 || rows.length === 0) e.variants = 'Cần ít nhất 1 biến thể.';
    }
    const keys = hasVariants ? rows.map((r) => r.key) : [SINGLE];
    for (const k of keys) {
      const re = checkRow(getRow(k), !existing[k]);
      for (const [f, msg] of Object.entries(re)) e[`rows.${k}.${f}`] = msg;
    }
    return e;
  }

  async function save() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      notify('Có ô chưa hợp lệ, bạn xem các chỗ tô đỏ.');
      return;
    }
    const sentRows = hasVariants ? rows.map((r) => r.key) : [SINGLE];
    const g1 = hasVariants ? groups[0] : undefined;
    const g2 = hasVariants ? groups[1] : undefined;
    const variants: ProductInput['variants'] = sentRows.map((key) => {
      const spec = rows.find((r) => r.key === key);
      const v = getRow(key);
      const id = existing[key];
      return {
        ...(id ? { id } : {}),
        option1Value: spec?.v1?.label.trim() ?? null,
        option2Value: spec?.v2?.label.trim() ?? null,
        price: v.price!,
        originalPrice: v.originalPrice,
        ...(id ? {} : { stock: v.stock ?? 0 }),
      };
    });
    const valueImages = (g1?.values ?? []).filter((v) => v.image);
    const sentImages: Array<{ kind: 'general' } | { kind: 'value'; key: string }> = [
      ...images.map(() => ({ kind: 'general' as const })),
      ...valueImages.map((v) => ({ kind: 'value' as const, key: v.key })),
    ];
    const body: ProductInput = {
      name: name.trim(),
      description: description.trim(),
      categoryId,
      weight: weight!,
      option1Name: g1?.name.trim() ?? null,
      option2Name: g2?.name.trim() ?? null,
      variants,
      images: [
        ...images.map((url) => ({ url, option1Value: null })),
        ...valueImages.map((v) => ({ url: v.image!, option1Value: v.label.trim() })),
      ],
    };
    setSaving(true);
    try {
      const saved = await api<SellerProduct>(
        isEdit ? productPath(initialProduct.id) : `${API.market}/shops/me/products`,
        { method: isEdit ? 'PUT' : 'POST', body },
      );
      queryClient.setQueryData(sellerProductKey(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY });
      if (isEdit) {
        notify('Đã lưu thay đổi sản phẩm.');
        onSaved?.(saved);
      } else {
        notify(
          shop.data?.status === 'SUSPENDED'
            ? 'Đã tạo sản phẩm. Hàng sẽ hiện trên sàn khi shop được khôi phục.'
            : 'Đã đăng sản phẩm, hàng đã lên sàn.',
        );
        router.replace('/seller/products');
      }
    } catch (err) {
      handleSaveError(err, sentRows, sentImages);
    } finally {
      setSaving(false);
    }
  }

  function handleSaveError(
    e: unknown,
    sentRows: string[],
    sentImages: Array<{ kind: 'general' } | { kind: 'value'; key: string }>,
  ) {
    if (!(e instanceof ApiError)) {
      notifyError(e);
      return;
    }
    const next: Errors = {};
    const index = typeof e.details.index === 'number' ? e.details.index : -1;
    switch (e.code) {
      case 'VALIDATION_ERROR':
        for (const [field, message] of Object.entries(e.fields)) {
          const m = /^variants\.(\d+)\.(\w+)$/.exec(field);
          const im = /^images\.(\d+)\.(\w+)$/.exec(field);
          if (m) {
            const key = sentRows[Number(m[1])];
            const spec = rows.find((r) => r.key === key);
            const f = m[2]!;
            if (key && (f === 'price' || f === 'originalPrice' || f === 'stock')) next[`rows.${key}.${f}`] = message;
            else if (f === 'option1Value' && spec?.v1) next[`value.${spec.v1.key}`] = message;
            else if (f === 'option2Value' && spec?.v2) next[`value.${spec.v2.key}`] = message;
            else next.variants = message;
          } else if (im) {
            const target = sentImages[Number(im[1])];
            if (target?.kind === 'value') next[`image.${target.key}`] = message;
            else next.images = message;
          } else if (field === 'option1Name') next['group.0.name'] = message;
          else if (field === 'option2Name') next['group.1.name'] = message;
          else next[field] = message;
        }
        notify(Object.keys(next).length ? 'Có ô chưa hợp lệ, bạn xem các chỗ tô đỏ.' : e.message);
        break;
      case 'DUPLICATE_VARIANT':
        next.variants = e.message;
        break;
      case 'VARIANT_RESERVED':
        next.variants = `${e.message} Bấm "Khôi phục" để giữ lại tổ hợp đó.`;
        break;
      case 'INVALID_IMAGE_URL': {
        const target = sentImages[index];
        if (target?.kind === 'value') next[`image.${target.key}`] = e.message;
        else next.images = e.message;
        break;
      }
      case 'INVALID_CATEGORY':
        next.categoryId = e.message;
        break;
      default:
        if (Object.keys(e.fields).length) Object.assign(next, e.fields);
        else notifyError(e);
    }
    setErrors(next);
  }

  const categoryOptions = (categories.data ?? []).flatMap((c) =>
    (c.children ?? []).map((ch) => ({ value: ch.id, label: ch.name, description: c.name })),
  );
  const status = live?.status ?? initialProduct?.status;
  const tips = [
    { ok: images.length >= 3, text: 'Thêm ít nhất 3 ảnh' },
    { ok: name.trim().length >= 25, text: 'Tên sản phẩm có 25–120 ký tự' },
    { ok: !!categoryId, text: 'Chọn danh mục' },
    { ok: description.trim().length >= 100, text: 'Mô tả có ít nhất 100 ký tự' },
    ...(hasVariants ? [{ ok: groups.some((g) => g.values.some((v) => v.image)), text: 'Ảnh cho từng phân loại' }] : []),
  ];
  const removedRows = hasVariants ? buildRows(groups, []).filter((r) => removed.includes(r.key)) : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {live ? <EditStatus product={live} shopActive={shop.data?.status === 'ACTIVE'} /> : null}
        {live?.status === 'REMOVED' ? (
          <View style={{ backgroundColor: colors.dangerSoft, padding: 12, borderRadius: radius.md, gap: 2 }}>
            <T bold color={colors.danger}>
              Sản phẩm bị quản trị viên gỡ khỏi sàn
            </T>
            {live.removedReason ? <T>Lý do: {live.removedReason}</T> : null}
          </View>
        ) : null}

        <Section title="Thông tin cơ bản">
          <T variant="label">Ảnh sản phẩm *</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {images.map((url, i) => (
              <View key={url}>
                <Img uri={url} size={84} contentFit="contain" style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border }} />
                {i === 0 ? (
                  <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)', borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md }}>
                    <T variant="caption" color="#fff" center>
                      Ảnh bìa
                    </T>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => setImages((imgs) => [url, ...imgs.filter((x) => x !== url)])}
                    style={{ position: 'absolute', bottom: 2, left: 2 }}
                    hitSlop={6}
                  >
                    <Ionicons name="star-outline" size={18} color={colors.warning} />
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setImages((imgs) => imgs.filter((x) => x !== url))}
                  style={{ position: 'absolute', top: -6, right: -6 }}
                  hitSlop={6}
                >
                  <Ionicons name="close-circle" size={22} color={colors.danger} />
                </Pressable>
              </View>
            ))}
            {images.length < PRODUCT_LIMITS.maxImages ? (
              <Pressable
                onPress={addImages}
                disabled={uploading}
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: errors.images ? colors.danger : colors.faint,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={uploading ? 'hourglass-outline' : 'camera-outline'} size={24} color={colors.muted} />
                <T variant="caption">
                  {images.length}/{PRODUCT_LIMITS.maxImages}
                </T>
              </Pressable>
            ) : null}
          </ScrollView>
          <T variant="caption" color={errors.images ? colors.danger : undefined}>
            {errors.images ??
              `JPG, PNG hoặc WebP, tối đa ${PRODUCT_LIMITS.imageMaxMb} MB. Ảnh đầu là ảnh bìa (bấm ☆ để đặt làm ảnh bìa).`}
          </T>

          <Field
            label="Tên sản phẩm *"
            value={name}
            maxLength={PRODUCT_LIMITS.nameMax}
            placeholder="Ví dụ: Ốp lưng silicon MagSafe cho iPhone 16"
            onChangeText={(t) => {
              setName(t);
              clear('name');
            }}
            error={errors.name}
            hint={`Gồm thương hiệu, tên dòng, đặc điểm chính. ${name.trim().length}/${PRODUCT_LIMITS.nameMax}`}
          />
          <SelectField
            label="Danh mục *"
            value={categoryId || null}
            options={categoryOptions}
            onChange={(v) => {
              setCategoryId(v);
              clear('categoryId');
            }}
            placeholder="Chọn danh mục"
            error={errors.categoryId}
            searchable
          />
          <Field
            label="Mô tả sản phẩm *"
            value={description}
            multiline
            maxLength={PRODUCT_LIMITS.descriptionMax}
            placeholder="Thông số, chất liệu, bảo hành, hướng dẫn dùng…"
            onChangeText={(t) => {
              setDescription(t);
              clear('description');
            }}
            error={errors.description}
            hint={`${description.trim().length}/${PRODUCT_LIMITS.descriptionMax} ký tự`}
          />
        </Section>

        <Section title="Phân loại, giá và tồn kho">
          <Row between>
            <View style={{ flex: 1 }}>
              <T bold>Sản phẩm có phân loại</T>
              <T variant="caption">Ví dụ màu sắc, dung lượng. Tối đa 2 nhóm, mỗi nhóm {PRODUCT_LIMITS.maxOptions} lựa chọn.</T>
            </View>
            <Button
              small
              title={hasVariants ? 'Đang bật' : 'Bật'}
              variant={hasVariants ? 'primary' : 'secondary'}
              onPress={() => toggleVariants(!hasVariants)}
            />
          </Row>
          {errors.variants ? <T color={colors.danger}>{errors.variants}</T> : null}

          {hasVariants ? (
            <View style={{ gap: 12 }}>
              {groups.map((g, gi) => (
                <View key={g.key} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, gap: 8 }}>
                  <Row between>
                    <T variant="label">Nhóm phân loại {gi + 1}</T>
                    <Button small variant="ghost" title="Xóa nhóm" icon="trash-outline" onPress={() => removeGroup(gi)} />
                  </Row>
                  <Field
                    value={g.name}
                    maxLength={PRODUCT_LIMITS.optionMax}
                    placeholder={gi === 0 ? 'Ví dụ: Màu sắc' : 'Ví dụ: Dung lượng'}
                    onChangeText={(t) => {
                      updateGroup(gi, (x) => ({ ...x, name: t }));
                      clear(`group.${gi}.name`);
                    }}
                    error={errors[`group.${gi}.name`]}
                  />
                  {g.values.map((v) => (
                    <View key={v.key} style={{ gap: 4 }}>
                      <Row gap={8}>
                        {gi === 0 ? (
                          <Pressable onPress={() => void pickValueImage(gi, v.key)}>
                            {v.image ? (
                              <Img uri={v.image} size={44} contentFit="contain" style={{ borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }} />
                            ) : (
                              <View style={{ width: 44, height: 44, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="image-outline" size={18} color={colors.muted} />
                              </View>
                            )}
                          </Pressable>
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Field
                            value={v.label}
                            maxLength={PRODUCT_LIMITS.optionMax}
                            placeholder="Nhập lựa chọn"
                            onChangeText={(t) => {
                              updateGroup(gi, (x) => ({ ...x, values: x.values.map((y) => (y.key === v.key ? { ...y, label: t } : y)) }));
                              clear(`value.${v.key}`);
                            }}
                            error={errors[`value.${v.key}`] ?? errors[`image.${v.key}`]}
                          />
                        </View>
                        {g.values.length > 1 ? (
                          <Pressable
                            hitSlop={6}
                            onPress={() => {
                              updateGroup(gi, (x) => ({ ...x, values: x.values.filter((y) => y.key !== v.key) }));
                              clear(`value.${v.key}`, `image.${v.key}`);
                            }}
                          >
                            <Ionicons name="close" size={20} color={colors.muted} />
                          </Pressable>
                        ) : null}
                      </Row>
                      {gi === 0 && v.image ? (
                        <Pressable
                          onPress={() =>
                            updateGroup(gi, (x) => ({ ...x, values: x.values.map((y) => (y.key === v.key ? { ...y, image: null } : y)) }))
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
                      onPress={() => updateGroup(gi, (x) => ({ ...x, values: [...x.values, newValue()] }))}
                    />
                  ) : null}
                  {gi === 0 ? <T variant="caption">Bấm ô ảnh để thêm ảnh riêng cho từng lựa chọn (ví dụ ảnh theo màu).</T> : null}
                </View>
              ))}
              {groups.length < PRODUCT_LIMITS.maxGroups ? (
                <Button variant="outline" icon="add" title="Thêm nhóm phân loại" onPress={addGroup} />
              ) : null}

              {rows.length > 1 ? (
                <View style={{ backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 8 }}>
                  <T variant="label">Điền nhanh cho tất cả biến thể</T>
                  <Row gap={8}>
                    <View style={{ flex: 1 }}>
                      <NumberField placeholder="Giá" value={bulk.price} onChange={(v) => setBulk((b) => ({ ...b, price: v }))} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <NumberField placeholder="Giá gốc" value={bulk.originalPrice} onChange={(v) => setBulk((b) => ({ ...b, originalPrice: v }))} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <NumberField placeholder="Tồn" maxDigits={6} value={bulk.stock} onChange={(v) => setBulk((b) => ({ ...b, stock: v }))} />
                    </View>
                  </Row>
                  <Button small title="Áp dụng cho tất cả" onPress={applyAll} />
                </View>
              ) : null}

              {rows.map((r) => (
                <VariantRowEditor
                  key={r.key}
                  title={[r.v1?.label.trim() || '(chưa đặt)', r.v2 ? r.v2.label.trim() || '(chưa đặt)' : null].filter(Boolean).join(' / ')}
                  value={getRow(r.key)}
                  onChange={(patch) => setRow(r.key, patch)}
                  errors={errors}
                  rowKey={r.key}
                  liveVariant={existing[r.key] ? liveVariants.get(existing[r.key]!) : undefined}
                  onStock={existing[r.key] ? () => setStockVariant(existing[r.key]!) : undefined}
                  onRemove={rows.length > 1 ? () => setRemoved((x) => [...x, r.key]) : undefined}
                />
              ))}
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
                          setRemoved((x) => x.filter((k) => k !== r.key));
                          clear('variants');
                        }}
                      />
                    ))}
                  </Row>
                </View>
              ) : null}
            </View>
          ) : (
            <VariantRowEditor
              value={getRow(SINGLE)}
              onChange={(patch) => setRow(SINGLE, patch)}
              errors={errors}
              rowKey={SINGLE}
              liveVariant={existing[SINGLE] ? liveVariants.get(existing[SINGLE]!) : undefined}
              onStock={existing[SINGLE] ? () => setStockVariant(existing[SINGLE]!) : undefined}
            />
          )}
        </Section>

        <Section title="Vận chuyển">
          <NumberField
            label="Khối lượng sau đóng gói *"
            suffix="gram"
            value={weight}
            maxDigits={6}
            onChange={(v) => {
              setWeight(v);
              clear('weight');
            }}
            error={errors.weight}
            hint="Dùng để tính phí giao hàng GHN."
          />
        </Section>

        <Section title="Gợi ý để bán tốt">
          {tips.map((t) => (
            <Row key={t.text} gap={6}>
              <Ionicons name={t.ok ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={t.ok ? colors.success : colors.faint} />
              <T muted={!t.ok}>{t.text}</T>
            </Row>
          ))}
        </Section>

        {isEdit && live ? (
          <Section title="Lịch sử tồn kho">
            <StockHistoryList productId={live.id} variants={live.variants} />
          </Section>
        ) : null}

        {status ? (
          <Row gap={6}>
            <T variant="caption">Trạng thái:</T>
            <ProductStatusBadge status={status} />
          </Row>
        ) : null}
        <Button
          title={isEdit ? 'Lưu thay đổi' : 'Đăng sản phẩm'}
          loading={saving}
          disabled={uploading}
          onPress={save}
        />
      </ScrollView>

      {live ? (
        <StockAdjustSheet productId={stockVariant ? live.id : null} initialVariantId={stockVariant} onClose={() => setStockVariant(null)} />
      ) : null}
    </View>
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
    <View style={{ borderWidth: title ? 1 : 0, borderColor: colors.border, borderRadius: radius.md, padding: title ? 10 : 0, gap: 8 }}>
      {title ? (
        <Row between>
          <T bold style={{ flex: 1 }} numberOfLines={1}>
            {title}
          </T>
          {liveVariant ? null : <Badge label="Mới" tone="info" />}
          {onRemove ? (
            <Pressable onPress={onRemove} hitSlop={6} style={{ marginLeft: 8 }}>
              <Ionicons name="trash-outline" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </Row>
      ) : null}
      <Row gap={8} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <NumberField label="Giá bán *" suffix="đ" value={value.price} onChange={(v) => onChange({ price: v })} error={errors[`rows.${key}.price`]} />
        </View>
        <View style={{ flex: 1 }}>
          <NumberField
            label="Giá gốc"
            suffix="đ"
            value={value.originalPrice}
            onChange={(v) => onChange({ originalPrice: v })}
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
          {onStock ? <Button small variant="outline" icon="cube-outline" title="Điều chỉnh tồn" onPress={onStock} /> : null}
        </Row>
      ) : (
        <NumberField
          label="Tồn kho ban đầu *"
          maxDigits={6}
          value={value.stock}
          onChange={(v) => onChange({ stock: v })}
          error={errors[`rows.${key}.stock`]}
        />
      )}
    </View>
  );
}

/** Dải trên form sửa: trạng thái, nút ẩn/hiện và xem trên sàn */
function EditStatus({ product, shopActive }: { product: SellerProduct; shopActive: boolean }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const hide = product.status === 'ACTIVE';
  async function toggle() {
    setBusy(true);
    try {
      const result = await api<SellerProduct>(`${productPath(product.id)}/status`, {
        method: 'PATCH',
        body: { status: hide ? 'HIDDEN' : 'ACTIVE' },
      });
      queryClient.setQueryData(sellerProductKey(product.id), result);
      void queryClient.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY });
      notify(hide ? 'Đã ẩn sản phẩm khỏi sàn.' : 'Sản phẩm đã bán trở lại.');
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: radius.md, padding: 12, gap: 8 }}>
      <Row between>
        <ProductStatusBadge status={product.status} />
        <T variant="caption">Đã bán {formatNumber(product.soldCount)}</T>
      </Row>
      <T variant="caption">Sửa xong bấm Lưu. Tồn kho của biến thể đã có đổi bằng nút Điều chỉnh tồn.</T>
      <Divider />
      <Row gap={8}>
        {product.status !== 'REMOVED' ? (
          <Button
            flex
            small
            variant="secondary"
            icon={hide ? 'eye-off-outline' : 'eye-outline'}
            title={hide ? 'Ẩn khỏi sàn' : 'Hiện lại (bán tiếp)'}
            loading={busy}
            onPress={toggle}
          />
        ) : null}
        {product.status === 'ACTIVE' && shopActive ? (
          <Button flex small variant="secondary" icon="open-outline" title="Xem trên sàn" onPress={() => router.push(`/product/${product.id}`)} />
        ) : null}
      </Row>
    </View>
  );
}
