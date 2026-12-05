/**
 * Kênh người bán › Trang shop (SHP-08), như apps/web/src/pages/seller/shop-page.tsx và SectionBuilder (scope shop):
 * tab Bố cục dựng trang shop bằng khối (thêm, sửa, xếp, ẩn, xóa, về mặc định); tab Nhóm hàng quản lý nhóm riêng.
 * Máy chủ kiểm lại mọi cấu hình (link trong ảnh chỉ nhận đường dẫn trong sàn).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import {
  Badge,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Img,
  Loading,
  notify,
  Row,
  SelectField,
  Sheet,
  T,
  Tabs,
} from '@/components/ui';
import { SellerProductPicker } from '@/features/seller/product-picker';
import { ConfirmSheet } from '@/features/seller/ui';
import { useCategories } from '@/features/shopping/catalog';
import { useMyShop } from '@/hooks/use-my-shop';
import { API, ApiError, api } from '@/lib/api';
import type { ProductSort, SellerGroup } from '@/lib/catalog-types';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';
import { LIMITS } from '@/lib/limits';
import { moveItem } from '@/lib/list';
import { errorMessage } from '@/lib/query';
import {
  SHOP_SECTION_INFO,
  type AdminSection,
  type SectionConfig,
  type SectionImage,
  type SectionInfo,
  type SectionType,
} from '@/lib/section-types';
import { cardStyle, colors, radius, space } from '@/theme';

const PATH = `${API.market}/shops/me/sections`;
const GROUPS_PATH = `${API.market}/shops/me/groups`;
const KEY = ['sections', 'shop'] as const;
export const SELLER_GROUPS_KEY = ['seller', 'groups'] as const;
/** Giới hạn nhập, khớp DTO của marketplace-service */
const TITLE_MAX = 100;
const CONTENT_MAX = 5000;
const ALT_MAX = 150;
const LINK_MAX = 300;
const IMAGES_MAX = 4;
const PRODUCTS_MAX = 20;
const GROUP_NAME_MAX = 60;
const GROUP_PRODUCTS_MAX = 200;

const SORTS: Array<{ value: ProductSort; label: string }> = [
  { value: 'best_selling', label: 'Bán chạy' },
  { value: 'newest', label: 'Mới nhất' },
  { value: 'rating', label: 'Đánh giá cao' },
  { value: 'price_asc', label: 'Giá thấp đến cao' },
  { value: 'price_desc', label: 'Giá cao đến thấp' },
];
/** Khối mà bản app đang chạy chưa biết */
const UNKNOWN: SectionInfo = {
  label: 'Khối',
  text: '',
  titled: false,
  single: false,
  editable: false,
};
const EMPTY_IMAGE: SectionImage = { imageUrl: '', alt: '', link: '/' };

type Tab = 'LAYOUT' | 'GROUPS';

export default function ShopPageScreen() {
  const [tab, setTab] = useState<Tab>('LAYOUT');
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Trang shop' }} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'LAYOUT', label: 'Bố cục' },
          { value: 'GROUPS', label: 'Nhóm hàng' },
        ]}
      />
      {tab === 'LAYOUT' ? <LayoutTab /> : <GroupsTab />}
    </View>
  );
}

/** Lỗi theo trường máy chủ trả về; lỗi khác báo nhanh */
function fieldErrors(e: unknown): Record<string, string> {
  if (e instanceof ApiError && Object.keys(e.fields).length) return e.fields;
  notify(errorMessage(e));
  return {};
}

// ----- Bố cục -----

type Editing = { type: SectionType; section: AdminSection | null } | null;

function LayoutTab() {
  const qc = useQueryClient();
  const shop = useMyShop();
  const shopId = shop.data?.shop?.id;
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => api<{ customized: boolean; sections: AdminSection[] }>(PATH),
  });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [confirm, setConfirm] = useState<'reset' | AdminSection | null>(null);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: KEY }),
      qc.invalidateQueries({ queryKey: ['shopping', 'shop-sections'] }),
    ]);
  const run = async (work: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    try {
      await work();
      if (message) notify(message);
    } catch (e) {
      notify(errorMessage(e));
      throw e;
    } finally {
      // Lỗi do vừa có người sửa thì cũng cần bản mới
      await refresh();
      setBusy(false);
    }
  };
  const sections = list.data?.sections ?? [];
  const customized = list.data?.customized ?? false;
  const move = (i: number, by: -1 | 1) => {
    const ids = moveItem(
      sections.map((s) => s.id!),
      i,
      by,
    );
    void run(() => api(`${PATH}/order`, { method: 'PUT', body: { ids } })).catch(() => {});
  };

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <T variant="caption">
        {customized
          ? 'Bố cục bạn tự xếp.'
          : 'Đang dùng bố cục mặc định, tự theo hàng ghim và nhóm hàng của bạn.'}
      </T>
      <Row>
        {shopId ? (
          <Button
            small
            flex
            variant="outline"
            icon="open-outline"
            title="Xem trang shop"
            onPress={() => router.push({ pathname: '/shop/[id]', params: { id: shopId } })}
          />
        ) : null}
        {customized ? (
          <Button
            small
            flex
            icon="add"
            title="Thêm khối"
            disabled={busy}
            onPress={() => setAdding(true)}
          />
        ) : (
          <Button
            small
            flex
            icon="grid-outline"
            title="Bắt đầu tùy chỉnh"
            loading={busy}
            disabled={list.isPending}
            onPress={() =>
              void run(
                () => api(`${PATH}/customize`, { method: 'POST' }),
                'Bạn có thể sửa từng khối.',
              ).catch(() => {})
            }
          />
        )}
      </Row>
    </View>
  );

  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <>
      <FlatList
        data={sections}
        keyExtractor={(s, i) => s.id ?? `default-${i}`}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: space.md, gap: space.sm }}
        refreshing={list.isRefetching}
        onRefresh={() => void list.refetch()}
        ListEmptyComponent={list.isPending ? <Loading full={false} /> : undefined}
        ListFooterComponent={
          customized ? (
            <Button
              small
              variant="ghost"
              icon="refresh"
              title="Về bố cục mặc định"
              disabled={busy}
              onPress={() => setConfirm('reset')}
            />
          ) : undefined
        }
        renderItem={({ item: s, index: i }) => {
          const info = SHOP_SECTION_INFO[s.type] ?? UNKNOWN;
          return (
            <View style={[cardStyle, { gap: 6 }, s.hidden && { opacity: 0.6 }]}>
              <Row between gap={6}>
                <T bold style={{ flex: 1 }}>
                  {i + 1}. {s.title ?? info.label}
                </T>
                {s.hidden ? <Badge label="Đã ẩn" tone="neutral" /> : null}
              </Row>
              <T variant="caption">
                {s.title ? `${info.label}. ` : ''}
                {info.text}
              </T>
              {customized ? (
                <Row gap={2} style={{ justifyContent: 'flex-end' }}>
                  <IconButton
                    name="arrow-up"
                    size={20}
                    accessibilityLabel={`Đưa ${info.label} lên`}
                    color={busy || i === 0 ? colors.faint : colors.text}
                    onPress={busy || i === 0 ? undefined : () => move(i, -1)}
                  />
                  <IconButton
                    name="arrow-down"
                    size={20}
                    accessibilityLabel={`Đưa ${info.label} xuống`}
                    color={busy || i === sections.length - 1 ? colors.faint : colors.text}
                    onPress={busy || i === sections.length - 1 ? undefined : () => move(i, 1)}
                  />
                  <IconButton
                    name={s.hidden ? 'eye-outline' : 'eye-off-outline'}
                    size={20}
                    accessibilityLabel={s.hidden ? `Hiện ${info.label}` : `Ẩn ${info.label}`}
                    onPress={
                      busy
                        ? undefined
                        : () =>
                            void run(
                              () =>
                                api(`${PATH}/${s.id}`, {
                                  method: 'PATCH',
                                  body: { hidden: !s.hidden },
                                }),
                              s.hidden ? 'Đã hiện khối.' : 'Đã ẩn khối.',
                            ).catch(() => {})
                    }
                  />
                  {info.editable ? (
                    <IconButton
                      name="create-outline"
                      size={20}
                      accessibilityLabel={`Sửa ${info.label}`}
                      onPress={busy ? undefined : () => setEditing({ type: s.type, section: s })}
                    />
                  ) : null}
                  <IconButton
                    name="trash-outline"
                    size={20}
                    color={busy || sections.length === 1 ? colors.faint : colors.danger}
                    accessibilityLabel={`Xóa ${info.label}`}
                    onPress={busy || sections.length === 1 ? undefined : () => setConfirm(s)}
                  />
                </Row>
              ) : null}
            </View>
          );
        }}
      />
      <AddSheet
        visible={adding}
        used={sections.map((s) => s.type)}
        onClose={() => setAdding(false)}
        onPick={(type) => {
          setAdding(false);
          if (SHOP_SECTION_INFO[type]?.editable) setEditing({ type, section: null });
          else {
            void run(
              () => api(PATH, { method: 'POST', body: { type } }),
              'Đã thêm khối ở cuối.',
            ).catch(() => {});
          }
        }}
      />
      {editing ? (
        <SectionSheet
          key={editing.section?.id ?? `new-${editing.type}`}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      ) : null}
      <ConfirmSheet
        visible={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'reset' ? 'Về bố cục mặc định?' : 'Xóa khối này?'}
        description={
          confirm === 'reset'
            ? 'Mọi khối bạn đã thêm và sửa sẽ bị bỏ.'
            : 'Muốn dùng lại sau này thì hãy ẩn thay vì xóa.'
        }
        confirmLabel={confirm === 'reset' ? 'Về mặc định' : 'Xóa'}
        danger
        onConfirm={() =>
          confirm === 'reset'
            ? run(() => api(`${PATH}/reset`, { method: 'POST' }), 'Đã về bố cục mặc định.')
            : run(
                () => api(`${PATH}/${(confirm as AdminSection).id}`, { method: 'DELETE' }),
                'Đã xóa khối.',
              )
        }
      />
    </>
  );
}

function AddSheet({
  visible,
  used,
  onClose,
  onPick,
}: {
  visible: boolean;
  used: SectionType[];
  onClose: () => void;
  onPick: (type: SectionType) => void;
}) {
  const types = Object.keys(SHOP_SECTION_INFO) as SectionType[];
  return (
    <Sheet visible={visible} onClose={onClose} title="Thêm khối">
      <T variant="caption">Khối mới nằm cuối trang, bạn đưa lên sau.</T>
      {types.map((type) => {
        const info = SHOP_SECTION_INFO[type]!;
        const taken = info.single && used.includes(type);
        return (
          <Pressable
            key={type}
            disabled={taken}
            onPress={() => onPick(type)}
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: space.sm,
              gap: 2,
              opacity: taken ? 0.5 : 1,
            }}
          >
            <T bold>{info.label}</T>
            <T variant="caption">{taken ? 'Trang shop đã có khối này.' : info.text}</T>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

/** Thêm / sửa một khối: tiêu đề và cấu hình theo loại */
function SectionSheet({
  editing,
  onClose,
  onSaved,
}: {
  editing: NonNullable<Editing>;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { type, section } = editing;
  const info = SHOP_SECTION_INFO[type] ?? UNKNOWN;
  const [title, setTitle] = useState(section?.title ?? '');
  const [config, setConfig] = useState<SectionConfig>(
    section?.config ?? (type === 'IMAGES' ? { images: [EMPTY_IMAGE] } : {}),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const change = (patch: Partial<SectionConfig>) => setConfig((c) => ({ ...c, ...patch }));

  const save = async () => {
    if (busy || uploading) return;
    setBusy(true);
    setErrors({});
    try {
      const body = { ...(info.titled ? { title: title.trim() || null } : {}), config };
      if (section) await api(`${PATH}/${section.id}`, { method: 'PATCH', body });
      else await api(PATH, { method: 'POST', body: { type, ...body } });
      await onSaved();
      notify(section ? 'Đã lưu khối.' : 'Đã thêm khối ở cuối.');
      onClose();
    } catch (e) {
      setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={() => !busy && !uploading && onClose()}
      title={`${section ? 'Sửa' : 'Thêm'} khối ${info.label.toLowerCase()}`}
      footer={
        <Row>
          <Button
            title="Hủy"
            variant="secondary"
            flex
            disabled={busy || uploading}
            onPress={onClose}
          />
          <Button
            title={section ? 'Lưu' : 'Thêm khối'}
            flex
            loading={busy}
            disabled={uploading}
            onPress={() => void save()}
          />
        </Row>
      }
    >
      <View style={{ gap: space.md }}>
        <T variant="caption">{info.text}</T>
        {info.titled ? (
          <Field
            label="Tiêu đề"
            maxLength={TITLE_MAX}
            value={title}
            onChangeText={setTitle}
            error={errors.title}
          />
        ) : null}
        {type === 'PRODUCTS' ? (
          <ProductsFields config={config} errors={errors} onChange={change} />
        ) : type === 'IMAGES' ? (
          <ImagesFields config={config} errors={errors} onChange={change} onBusy={setUploading} />
        ) : type === 'TEXT' ? (
          <Field
            label="Nội dung"
            multiline
            maxLength={CONTENT_MAX}
            value={config.content ?? ''}
            onChangeText={(content) => change({ content })}
            error={errors['config.content']}
            hint="Viết như web: dòng bắt đầu bằng # là tiêu đề, - là danh sách, [chữ](đường dẫn) là link."
          />
        ) : null}
      </View>
    </Sheet>
  );
}

interface FieldsProps {
  config: SectionConfig;
  errors: Record<string, string>;
  onChange: (patch: Partial<SectionConfig>) => void;
}

type ShopSource = 'auto' | 'pinned' | 'group' | 'manual';
const SHOP_SOURCES: Array<[ShopSource, string]> = [
  ['auto', 'Theo danh mục'],
  ['pinned', 'Hàng ghim'],
  ['group', 'Nhóm hàng'],
  ['manual', 'Tự chọn'],
];

/** Nguồn hàng của khối sản phẩm ở trang shop */
function ProductsFields({ config, errors, onChange }: FieldsProps) {
  const [source, setSource] = useState<ShopSource>(
    config.productIds?.length
      ? 'manual'
      : config.groupId
        ? 'group'
        : config.pinned
          ? 'pinned'
          : 'auto',
  );
  const categories = useCategories();
  const groups = useQuery({
    queryKey: SELLER_GROUPS_KEY,
    queryFn: () => api<SellerGroup[]>(GROUPS_PATH),
    enabled: source === 'group',
  });
  const categoryOptions = [
    { value: '', label: 'Mọi danh mục' },
    ...(categories.data ?? []).flatMap((c) => [
      { value: c.id, label: `Cả ${c.name}` },
      ...(c.children ?? []).map((x) => ({ value: x.id, label: `${c.name} › ${x.name}` })),
    ]),
  ];
  return (
    <View style={{ gap: space.md }}>
      <Row wrap gap={6}>
        {SHOP_SOURCES.map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            active={source === value}
            onPress={() => {
              setSource(value);
              onChange({
                productIds: undefined,
                groupId: undefined,
                pinned: value === 'pinned' ? true : undefined,
              });
            }}
          />
        ))}
      </Row>
      {source === 'auto' ? (
        <>
          <SelectField
            label="Danh mục"
            searchable
            value={config.categoryId ?? ''}
            options={categoryOptions}
            onChange={(v) => onChange({ categoryId: v || null })}
            error={errors['config.categoryId']}
          />
          <SelectField
            label="Sắp xếp"
            value={config.sort ?? 'best_selling'}
            options={SORTS}
            onChange={(sort) => onChange({ sort })}
            error={errors['config.sort']}
          />
        </>
      ) : source === 'pinned' ? (
        <T muted>Các sản phẩm bạn ghim ở trang Sản phẩm, ghim sau đứng trước.</T>
      ) : source === 'group' ? (
        <SelectField
          label="Nhóm hàng"
          placeholder={groups.isPending ? 'Đang tải…' : 'Chọn nhóm'}
          disabled={groups.isPending}
          value={config.groupId ?? null}
          options={(groups.data ?? []).map((g) => ({
            value: g.id,
            label: `${g.name} (${g.products.length})`,
          }))}
          onChange={(groupId) => onChange({ groupId })}
          error={errors['config.groupId']}
        />
      ) : (
        <View style={{ gap: 4 }}>
          <T bold>Sản phẩm</T>
          <SellerProductPicker
            ids={config.productIds ?? []}
            max={PRODUCTS_MAX}
            onChange={(productIds) => onChange({ productIds })}
          />
          {errors['config.productIds'] ? (
            <T variant="caption" color={colors.danger}>
              {errors['config.productIds']}
            </T>
          ) : null}
        </View>
      )}
      <SelectField
        label="Số hàng trên máy tính"
        value={config.rows ?? 1}
        options={[
          { value: 1, label: '1 hàng (5 sản phẩm)' },
          { value: 2, label: '2 hàng (10 sản phẩm)' },
        ]}
        onChange={(rows) => onChange({ rows: rows as 1 | 2 })}
      />
    </View>
  );
}

function ImagesFields({
  config,
  errors,
  onChange,
  onBusy,
}: FieldsProps & { onBusy: (busy: boolean) => void }) {
  const images = config.images ?? [];
  const [uploadingAt, setUploadingAt] = useState<number | null>(null);
  const set = (i: number, patch: Partial<SectionImage>) =>
    onChange({ images: images.map((img, j) => (j === i ? { ...img, ...patch } : img)) });

  const upload = async (i: number) => {
    const [asset] = await pickImages(1);
    if (!asset) return;
    const problem = checkImage(asset, LIMITS.shopCoverMaxMb);
    if (problem) return notify(problem);
    setUploadingAt(i);
    onBusy(true);
    try {
      const { url } = await uploadImage<{ url: string }>(
        `${API.market}/uploads/shop-page-image`,
        asset,
      );
      set(i, { imageUrl: url });
    } catch (e) {
      notify(uploadError(e, LIMITS.shopCoverMaxMb));
    } finally {
      setUploadingAt(null);
      onBusy(false);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      {images.map((img, i) => (
        <View
          key={i}
          style={{
            gap: space.sm,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: space.sm,
          }}
        >
          <Row between>
            <T bold>Ảnh {i + 1}</T>
            {images.length > 1 ? (
              <Button
                small
                variant="ghost"
                icon="trash-outline"
                title="Bỏ"
                onPress={() => onChange({ images: images.filter((_, j) => j !== i) })}
              />
            ) : null}
          </Row>
          <Pressable
            onPress={() => void upload(i)}
            disabled={uploadingAt !== null}
            accessibilityLabel={img.imageUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
            style={{
              aspectRatio: images.length === 1 ? 16 / 5 : 23 / 10,
              borderRadius: radius.md,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: errors[`config.images.${i}.imageUrl`] ? colors.danger : colors.faint,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {uploadingAt === i ? (
              <ActivityIndicator color={colors.primary} />
            ) : img.imageUrl ? (
              <Img uri={img.imageUrl} style={{ width: '100%', height: '100%' }} />
            ) : (
              <T muted>Chọn ảnh (tối đa {LIMITS.shopCoverMaxMb} MB)</T>
            )}
          </Pressable>
          {errors[`config.images.${i}.imageUrl`] ? (
            <T variant="caption" color={colors.danger}>
              {errors[`config.images.${i}.imageUrl`]}
            </T>
          ) : null}
          <Field
            label="Mô tả ảnh"
            maxLength={ALT_MAX}
            value={img.alt}
            onChangeText={(alt) => set(i, { alt })}
            error={errors[`config.images.${i}.alt`]}
          />
          <Field
            label="Trang mở khi bấm"
            maxLength={LINK_MAX}
            autoCapitalize="none"
            autoCorrect={false}
            value={img.link}
            onChangeText={(link) => set(i, { link })}
            error={errors[`config.images.${i}.link`]}
            hint="Đường dẫn trong sàn, ví dụ /danh-muc/laptop"
          />
        </View>
      ))}
      {errors['config.images'] ? (
        <T variant="caption" color={colors.danger}>
          {errors['config.images']}
        </T>
      ) : null}
      {images.length < IMAGES_MAX ? (
        <Button
          small
          variant="outline"
          icon="add"
          title="Thêm ảnh"
          onPress={() => onChange({ images: [...images, EMPTY_IMAGE] })}
        />
      ) : null}
    </View>
  );
}

// ----- Nhóm hàng -----

function GroupsTab() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: SELLER_GROUPS_KEY,
    queryFn: () => api<SellerGroup[]>(GROUPS_PATH),
  });
  const [editing, setEditing] = useState<{ group: SellerGroup | null } | null>(null);
  const [deleting, setDeleting] = useState<SellerGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = list.data ?? [];

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: SELLER_GROUPS_KEY }),
      qc.invalidateQueries({ queryKey: ['shopping', 'public-shop'] }),
      qc.invalidateQueries({ queryKey: ['shopping', 'shop-sections'] }),
    ]);
  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) notify(done);
    } catch (e) {
      notify(errorMessage(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const move = (i: number, by: -1 | 1) => {
    const ids = moveItem(
      groups.map((g) => g.id),
      i,
      by,
    );
    void run(() => api(`${GROUPS_PATH}/order`, { method: 'PUT', body: { ids } }));
  };

  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.id}
        contentContainerStyle={{ padding: space.md, gap: space.sm }}
        refreshing={list.isRefetching}
        onRefresh={() => void list.refetch()}
        ListHeaderComponent={
          <View style={{ gap: space.sm, paddingBottom: space.sm }}>
            <T variant="caption">Nhóm riêng của shop, một sản phẩm nằm được trong nhiều nhóm.</T>
            <Button icon="add" title="Thêm nhóm" onPress={() => setEditing({ group: null })} />
          </View>
        }
        ListEmptyComponent={
          list.isPending ? (
            <Loading full={false} />
          ) : (
            <EmptyState icon="folder-outline" title="Chưa có nhóm hàng nào" />
          )
        }
        renderItem={({ item: g, index: i }) => {
          const selling = g.products.filter((p) => p.status === 'ACTIVE').length;
          return (
            <View style={[cardStyle, { gap: 4 }, g.hidden && { opacity: 0.6 }]}>
              <Row between gap={6}>
                <T bold style={{ flex: 1 }}>
                  {g.name}
                </T>
                {g.hidden ? <Badge label="Đã ẩn" tone="neutral" /> : null}
              </Row>
              <T variant="caption">
                {g.products.length} sản phẩm
                {selling < g.products.length ? `, ${selling} đang bán` : ''}
              </T>
              <Row gap={2} style={{ justifyContent: 'flex-end' }}>
                <IconButton
                  name="arrow-up"
                  size={20}
                  accessibilityLabel={`Đưa ${g.name} lên`}
                  color={busy || i === 0 ? colors.faint : colors.text}
                  onPress={busy || i === 0 ? undefined : () => move(i, -1)}
                />
                <IconButton
                  name="arrow-down"
                  size={20}
                  accessibilityLabel={`Đưa ${g.name} xuống`}
                  color={busy || i === groups.length - 1 ? colors.faint : colors.text}
                  onPress={busy || i === groups.length - 1 ? undefined : () => move(i, 1)}
                />
                <IconButton
                  name={g.hidden ? 'eye-outline' : 'eye-off-outline'}
                  size={20}
                  accessibilityLabel={g.hidden ? `Hiện ${g.name}` : `Ẩn ${g.name}`}
                  onPress={
                    busy
                      ? undefined
                      : () =>
                          void run(
                            () =>
                              api(`${GROUPS_PATH}/${g.id}`, {
                                method: 'PATCH',
                                body: { hidden: !g.hidden },
                              }),
                            g.hidden ? 'Đã hiện nhóm.' : 'Đã ẩn nhóm.',
                          )
                  }
                />
                <IconButton
                  name="create-outline"
                  size={20}
                  accessibilityLabel={`Sửa ${g.name}`}
                  onPress={busy ? undefined : () => setEditing({ group: g })}
                />
                <IconButton
                  name="trash-outline"
                  size={20}
                  color={busy ? colors.faint : colors.danger}
                  accessibilityLabel={`Xóa ${g.name}`}
                  onPress={busy ? undefined : () => setDeleting(g)}
                />
              </Row>
            </View>
          );
        }}
      />
      {editing ? (
        <GroupSheet
          key={editing.group?.id ?? 'new'}
          group={editing.group}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      ) : null}
      <ConfirmSheet
        visible={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Xóa nhóm ${deleting?.name ?? ''}?`}
        description="Sản phẩm trong nhóm vẫn bán bình thường."
        confirmLabel="Xóa"
        danger
        onConfirm={() =>
          run(() => api(`${GROUPS_PATH}/${deleting!.id}`, { method: 'DELETE' }), 'Đã xóa nhóm.')
        }
      />
    </>
  );
}

function GroupSheet({
  group,
  onClose,
  onSaved,
}: {
  group: SellerGroup | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [ids, setIds] = useState(() => (group?.products ?? []).map((p) => p.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return setErrors({ name: 'Vui lòng nhập tên nhóm.' });
    if (busy) return;
    setBusy(true);
    try {
      await api(group ? `${GROUPS_PATH}/${group.id}` : GROUPS_PATH, {
        method: group ? 'PATCH' : 'POST',
        body: { name: name.trim(), productIds: ids },
      });
      await onSaved();
      notify(group ? 'Đã lưu nhóm hàng.' : 'Đã thêm nhóm hàng.');
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'GROUP_EXISTS') setErrors({ name: e.message });
      else setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={() => !busy && onClose()}
      title={group ? `Sửa nhóm ${group.name}` : 'Thêm nhóm hàng'}
      footer={
        <Row>
          <Button title="Hủy" variant="secondary" flex disabled={busy} onPress={onClose} />
          <Button
            title={group ? 'Lưu' : 'Thêm nhóm'}
            flex
            loading={busy}
            onPress={() => void save()}
          />
        </Row>
      }
    >
      <View style={{ gap: space.md }}>
        <T variant="caption">Sản phẩm hiện theo thứ tự dưới đây, tối đa {GROUP_PRODUCTS_MAX}.</T>
        <Field
          label="Tên nhóm"
          maxLength={GROUP_NAME_MAX}
          value={name}
          onChangeText={(x) => {
            setName(x);
            setErrors({});
          }}
          error={errors.name}
        />
        <View style={{ gap: 4 }}>
          <T bold>Sản phẩm</T>
          <SellerProductPicker
            ids={ids}
            max={GROUP_PRODUCTS_MAX}
            onChange={setIds}
            known={group?.products}
          />
          {errors.productIds ? (
            <T variant="caption" color={colors.danger}>
              {errors.productIds}
            </T>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}
