/**
 * Form thêm / sửa sản phẩm (CAT-02, CAT-03, CAT-05, CAT-06), port từ apps/web/src/pages/seller/product-form.tsx:
 * ảnh (product-images.tsx), tên, danh mục, thương hiệu, mô tả; thông số (product-specs.tsx); phân loại sinh bảng
 * biến thể (product-variants.tsx); khối lượng. Biến thể đã có đổi tồn bằng "Điều chỉnh tồn", không sửa trực tiếp.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  Button,
  Divider,
  Field,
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
import type { ProductInput, SellerProduct } from '@/lib/catalog-types';
import { formatNumber } from '@/lib/format';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { specsToSend, type SpecRow } from '@/lib/specs';
import { colors, radius, space } from '@/theme';
import { ProductStatusBadge } from './labels';
import { ProductImagesField } from './product-images';
import { BrandField, SpecEditor, specErrorKey, useSpecTemplate } from './product-specs';
import {
  newKey,
  SINGLE,
  useVariants,
  validateVariants,
  VariantSection,
  variantsFrom,
  type Errors,
} from './product-variants';
import { productPath, SELLER_PRODUCTS_KEY, sellerProductKey, useCategoryTree } from './queries';
import { StockAdjustSheet, StockHistoryList } from './stock';
import { NumberField } from './ui';

type SentImage = { kind: 'general' } | { kind: 'value'; key: string };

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
  const p = initialProduct;
  const queryClient = useQueryClient();
  const categories = useCategoryTree();
  const shop = useMyShop();
  const variantInit = useMemo(() => variantsFrom(initialProduct), [initialProduct]);

  const [name, setName] = useState(p?.name ?? '');
  const [description, setDescription] = useState(p?.description ?? '');
  const [categoryId, setCategoryId] = useState(p?.categoryId ?? '');
  const [brandId, setBrandId] = useState<string | null>(p?.brand?.id ?? null);
  const [specs, setSpecs] = useState<SpecRow[]>(() =>
    (p?.specs ?? []).map((s) => ({ ...s, id: newKey() })),
  );
  const [weight, setWeight] = useState<number | null>(p?.weight ?? null);
  const [images, setImages] = useState<string[]>(
    () => p?.images.filter((i) => i.option1Value === null).map((i) => i.url) ?? [],
  );
  const [errors, setErrors] = useState<Errors>({});
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stockVariant, setStockVariant] = useState<string | null>(null);
  const template = useSpecTemplate(categoryId);

  const clear = (...keys: string[]) =>
    setErrors((e) => {
      const next = { ...e };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  const v = useVariants(variantInit, clear);
  const liveVariants = useMemo(() => new Map((live?.variants ?? []).map((x) => [x.id, x])), [live]);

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
    else if (d > PRODUCT_LIMITS.descriptionMax)
      e.description = `Mô tả tối đa ${PRODUCT_LIMITS.descriptionMax} ký tự.`;
    if (weight === null) e.weight = 'Vui lòng nhập khối lượng.';
    else if (weight < 1 || weight > PRODUCT_LIMITS.weightMax)
      e.weight = `Khối lượng từ 1 đến ${formatNumber(PRODUCT_LIMITS.weightMax)} g.`;
    if (images.length === 0) e.images = 'Cần ít nhất 1 ảnh sản phẩm.';
    validateVariants(v, e);
    return e;
  }

  async function save() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      notify('Có ô chưa hợp lệ, bạn xem các chỗ tô đỏ.');
      return;
    }
    const sentSpecs = specsToSend(specs, template.data ?? []);
    // Gửi: thứ tự biến thể/ảnh để đổi lỗi `variants.2.price` về đúng ô
    const sentRows = v.hasVariants ? v.rows.map((r) => r.key) : [SINGLE];
    const g1 = v.hasVariants ? v.groups[0] : undefined;
    const g2 = v.hasVariants ? v.groups[1] : undefined;
    const variants: ProductInput['variants'] = sentRows.map((key) => {
      const spec = v.rows.find((r) => r.key === key);
      const row = v.getRow(key);
      const id = v.existing[key];
      return {
        ...(id ? { id } : {}),
        option1Value: spec?.v1?.label.trim() ?? null,
        option2Value: spec?.v2?.label.trim() ?? null,
        price: row.price!,
        originalPrice: row.originalPrice,
        ...(id ? {} : { stock: row.stock ?? 0 }),
      };
    });
    const valueImages = (g1?.values ?? []).filter((x) => x.image);
    const sentImages: SentImage[] = [
      ...images.map(() => ({ kind: 'general' as const })),
      ...valueImages.map((x) => ({ kind: 'value' as const, key: x.key })),
    ];
    const body: ProductInput = {
      name: name.trim(),
      description: description.trim(),
      categoryId,
      brandId,
      specs: sentSpecs.specs,
      weight: weight!,
      option1Name: g1?.name.trim() ?? null,
      option2Name: g2?.name.trim() ?? null,
      variants,
      images: [
        ...images.map((url) => ({ url, option1Value: null })),
        ...valueImages.map((x) => ({ url: x.image!, option1Value: x.label.trim() })),
      ],
    };
    setSaving(true);
    try {
      const saved = await api<SellerProduct>(
        isEdit ? productPath(initialProduct.id) : `${API.market}/shops/me/products`,
        {
          method: isEdit ? 'PUT' : 'POST',
          body,
        },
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
      handleSaveError(err, sentRows, sentImages, sentSpecs.ids);
    } finally {
      setSaving(false);
    }
  }

  function handleSaveError(
    e: unknown,
    sentRows: string[],
    sentImages: SentImage[],
    sentSpecs: string[],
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
          const sm = /^specs\.(\d+)\.(label|value)$/.exec(field);
          const specRow = sm && sentSpecs[Number(sm[1])];
          if (specRow) {
            next[specErrorKey(specRow, sm[2] as 'label' | 'value')] = message;
            continue;
          }
          const m = /^variants\.(\d+)\.(\w+)$/.exec(field);
          const im = /^images\.(\d+)\.(\w+)$/.exec(field);
          if (m) {
            const key = sentRows[Number(m[1])];
            const spec = v.rows.find((r) => r.key === key);
            const f = m[2]!;
            if (key && (f === 'price' || f === 'originalPrice' || f === 'stock'))
              next[`rows.${key}.${f}`] = message;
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
      case 'INVALID_BRAND':
        next.brandId = e.message;
        break;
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
    { ok: specs.filter((s) => s.value.trim()).length >= 3, text: 'Điền ít nhất 3 thông số' },
    { ok: description.trim().length >= 100, text: 'Mô tả có ít nhất 100 ký tự' },
    ...(v.hasVariants
      ? [
          {
            ok: v.groups.some((g) => g.values.some((x) => x.image)),
            text: 'Ảnh cho từng phân loại',
          },
        ]
      : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
      >
        {live ? <EditStatus product={live} shopActive={shop.data?.status === 'ACTIVE'} /> : null}
        {live?.status === 'REMOVED' ? (
          <View
            style={{
              backgroundColor: colors.dangerSoft,
              padding: space.md,
              borderRadius: radius.md,
              gap: 2,
            }}
          >
            <T bold color={colors.danger}>
              Sản phẩm bị quản trị viên gỡ khỏi sàn
            </T>
            {live.removedReason ? <T>Lý do: {live.removedReason}</T> : null}
          </View>
        ) : null}

        <Section title="Thông tin cơ bản">
          <ProductImagesField
            images={images}
            onChange={(fn) => {
              setImages(fn);
              clear('images');
            }}
            uploading={uploading}
            setUploading={setUploading}
            error={errors.images}
          />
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
            onChange={(id) => {
              setCategoryId(id);
              clear('categoryId');
            }}
            placeholder="Chọn danh mục"
            error={errors.categoryId}
            searchable
          />
          <BrandField
            value={brandId}
            onChange={(id) => {
              setBrandId(id);
              clear('brandId');
            }}
            productName={name}
            current={initialProduct?.brand}
            error={errors.brandId}
          />
          <Field
            label="Mô tả sản phẩm *"
            value={description}
            multiline
            maxLength={PRODUCT_LIMITS.descriptionMax}
            placeholder="Chất liệu, kích thước, bảo hành, đổi trả… Xuống dòng để tách ý."
            onChangeText={(t) => {
              setDescription(t);
              clear('description');
            }}
            error={errors.description}
            hint={`${description.trim().length}/${PRODUCT_LIMITS.descriptionMax} ký tự`}
          />
        </Section>

        <Section title="Thông số">
          <T variant="caption">Người mua xem và lọc theo các thông số này.</T>
          <SpecEditor
            categoryId={categoryId}
            rows={specs}
            errors={errors}
            onChange={(rows) => {
              setSpecs(rows);
              setErrors((cur) =>
                Object.fromEntries(Object.entries(cur).filter(([k]) => !k.startsWith('spec.'))),
              );
            }}
          />
        </Section>

        <Section title="Phân loại, giá và tồn kho">
          <VariantSection
            v={v}
            errors={errors}
            clear={clear}
            liveVariants={liveVariants}
            onStock={setStockVariant}
            setUploading={setUploading}
          />
        </Section>

        <Section title="Vận chuyển">
          <NumberField
            label="Khối lượng sau đóng gói *"
            suffix="gram"
            value={weight}
            maxDigits={6}
            onChange={(x) => {
              setWeight(x);
              clear('weight');
            }}
            error={errors.weight}
            hint="Dùng để tính phí giao hàng GHN."
          />
        </Section>

        <Section title="Gợi ý để bán tốt">
          {tips.map((t) => (
            <Row key={t.text} gap={6}>
              <Ionicons
                name={t.ok ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={t.ok ? colors.success : colors.faint}
              />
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
        <StockAdjustSheet
          productId={stockVariant ? live.id : null}
          initialVariantId={stockVariant}
          onClose={() => setStockVariant(null)}
        />
      ) : null}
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
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: radius.md,
        padding: space.md,
        gap: space.sm,
      }}
    >
      <Row between>
        <ProductStatusBadge status={product.status} />
        <T variant="caption">Đã bán {formatNumber(product.soldCount)}</T>
      </Row>
      <T variant="caption">
        Sửa xong bấm Lưu. Tồn kho của biến thể đã có đổi bằng nút Điều chỉnh tồn.
      </T>
      <Divider />
      <Row gap={space.sm}>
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
          <Button
            flex
            small
            variant="secondary"
            icon="open-outline"
            title="Xem trên sàn"
            onPress={() => router.push(`/product/${product.id}`)}
          />
        ) : null}
      </Row>
    </View>
  );
}
