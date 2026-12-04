import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  confirm,
  Divider,
  EmptyState,
  Field,
  Ionicons,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  SelectField,
  Sheet,
  T,
} from '@/components/ui';
import { CATEGORY_ICONS } from '@/features/admin/category-icons';
import { API, api, ApiError } from '@/lib/api';
import type { AdminCategory } from '@/lib/catalog-types';
import { formatNumber } from '@/lib/format';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';
import { LIMITS } from '@/lib/limits';
import { colors, radius } from '@/theme';

const KEY = ['admin', 'categories'] as const;
const PATH = `${API.market}/admin/categories`;

/** "Điện thoại & Phụ kiện" → "dien-thoai-phu-kien" (bỏ dấu tiếng Việt, gạch nối) */
function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

type Editing =
  { mode: 'create'; parentId: string | null } | { mode: 'edit'; category: AdminCategory } | null;

/**
 * Quản trị › Danh mục (CAT-01, MODERATION): cây 2 cấp kèm số sản phẩm, thêm/sửa/ẩn/xóa.
 * Danh mục ẩn không hiện trên menu và không chọn được cho sản phẩm mới; sản phẩm đã gắn vẫn bán.
 * Danh mục cấp 1 có icon và ảnh ở trang chủ (ô "Mua theo danh mục").
 */
export default function CategoriesScreen() {
  const tree = useQuery({ queryKey: KEY, queryFn: () => api<AdminCategory[]>(PATH) });
  return (
    <RequirePermission any={['MODERATION']}>
      <Stack.Screen options={{ title: 'Danh mục' }} />
      <QueryView query={tree}>
        {(roots) => (
          <CategoryTree
            roots={roots}
            refetch={() => void tree.refetch()}
            refreshing={tree.isRefetching}
          />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function CategoryTree({
  roots,
  refetch,
  refreshing,
}: {
  roots: AdminCategory[];
  refetch: () => void;
  refreshing: boolean;
}) {
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing>(null);
  const [menu, setMenu] = useState<{ c: AdminCategory; level: 1 | 2; childCount: number } | null>(
    null,
  );

  const stats = useMemo(() => {
    const children = roots.flatMap((r) => r.children ?? []);
    return {
      roots: roots.length,
      children: children.length,
      hidden: [...roots, ...children].filter((c) => c.hidden).length,
    };
  }, [roots]);

  // Danh mục đổi thì cả cây quản trị và cây danh mục của khu mua hàng đều tải lại
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: KEY }),
      queryClient.invalidateQueries({ queryKey: ['categories'] }),
    ]);

  async function toggleHidden(c: AdminCategory) {
    try {
      await api(`${PATH}/${c.id}`, { method: 'PATCH', body: { hidden: !c.hidden } });
      await refresh();
      notify(c.hidden ? `Đã hiện "${c.name}" trên sàn.` : `Đã ẩn "${c.name}" khỏi menu.`);
    } catch (e) {
      notifyError(e);
    }
  }

  async function remove(c: AdminCategory) {
    const ok = await confirm(
      `Xóa danh mục "${c.name}"?`,
      'Danh mục chưa có sản phẩm nào nên xóa hẳn được. Thao tác không hoàn tác.',
      'Xóa danh mục',
      true,
    );
    if (!ok) return;
    try {
      await api(`${PATH}/${c.id}`, { method: 'DELETE' });
      notify(`Đã xóa danh mục "${c.name}".`);
      await refresh();
    } catch (e) {
      // Vừa có sản phẩm/danh mục con gắn vào: báo lý do và tải lại cây
      if (e instanceof ApiError && e.code === 'CATEGORY_IN_USE') void refresh();
      notifyError(e);
    }
  }

  const allOpen = collapsed.size === 0;

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <Button
        title="Thêm danh mục cấp 1"
        icon="add"
        small
        onPress={() => setEditing({ mode: 'create', parentId: null })}
      />
      <Row between>
        <T variant="caption">
          {stats.roots} danh mục cấp 1 · {stats.children} danh mục con
          {stats.hidden > 0 ? ` · ${stats.hidden} đang ẩn` : ''}
        </T>
        {roots.length > 0 ? (
          <Button
            title={allOpen ? 'Thu gọn tất cả' : 'Mở tất cả'}
            variant="ghost"
            small
            onPress={() => setCollapsed(allOpen ? new Set(roots.map((r) => r.id)) : new Set())}
          />
        ) : null}
      </Row>

      {roots.length === 0 ? (
        <EmptyState icon="grid-outline" title="Chưa có danh mục nào" />
      ) : (
        roots.map((root) => {
          const open = !collapsed.has(root.id);
          const children = root.children ?? [];
          return (
            <Card key={root.id} style={{ padding: 0, overflow: 'hidden' }}>
              <CategoryRow
                c={root}
                level={1}
                open={open}
                childCount={children.length}
                onToggle={() =>
                  setCollapsed((prev) => {
                    const s = new Set(prev);
                    if (s.has(root.id)) s.delete(root.id);
                    else s.add(root.id);
                    return s;
                  })
                }
                onMenu={() => setMenu({ c: root, level: 1, childCount: children.length })}
              />
              {open ? (
                <View style={{ backgroundColor: colors.subtle }}>
                  {children.map((child) => (
                    <View key={child.id}>
                      <Divider />
                      <CategoryRow
                        c={child}
                        level={2}
                        parentHidden={root.hidden}
                        onMenu={() => setMenu({ c: child, level: 2, childCount: 0 })}
                      />
                    </View>
                  ))}
                  <Divider />
                  <Pressable
                    onPress={() => setEditing({ mode: 'create', parentId: root.id })}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      padding: 12,
                      paddingLeft: 40,
                    }}
                  >
                    <Ionicons name="add" size={16} color={colors.primary} />
                    <T color={colors.primary}>Thêm danh mục con</T>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      <T variant="caption">
        Chỉ xóa được danh mục chưa có sản phẩm và không có danh mục con; còn lại hãy ẩn. Mọi thay
        đổi đều ghi nhật ký.
      </T>

      {/* Menu thao tác của một danh mục */}
      <Sheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.c.name}>
        {menu ? (
          <View style={{ gap: 8 }}>
            <Button
              title="Sửa"
              icon="create-outline"
              variant="secondary"
              onPress={() => {
                setEditing({ mode: 'edit', category: menu.c });
                setMenu(null);
              }}
            />
            {menu.level === 1 ? (
              <Button
                title="Thêm danh mục con"
                icon="folder-open-outline"
                variant="secondary"
                onPress={() => {
                  setEditing({ mode: 'create', parentId: menu.c.id });
                  setMenu(null);
                }}
              />
            ) : null}
            <Button
              title={menu.c.hidden ? 'Hiện lại trên sàn' : 'Ẩn khỏi menu'}
              icon={menu.c.hidden ? 'eye-outline' : 'eye-off-outline'}
              variant="secondary"
              onPress={() => {
                void toggleHidden(menu.c);
                setMenu(null);
              }}
            />
            {menu.c.productCount === 0 && menu.childCount === 0 ? (
              <Button
                title="Xóa"
                icon="trash-outline"
                variant="danger"
                onPress={() => {
                  void remove(menu.c);
                  setMenu(null);
                }}
              />
            ) : (
              <T variant="caption">
                {menu.childCount > 0
                  ? 'Còn danh mục con nên không xóa được, hãy ẩn thay vì xóa.'
                  : `Đã có ${formatNumber(menu.c.productCount)} sản phẩm nên không xóa được, hãy ẩn thay vì xóa.`}
              </T>
            )}
          </View>
        ) : null}
      </Sheet>

      <CategoryForm
        editing={editing}
        roots={roots}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </Screen>
  );
}

function HiddenBadge({ c, parentHidden }: { c: AdminCategory; parentHidden?: boolean }) {
  if (c.hidden) return <Badge label="Đã ẩn" />;
  if (parentHidden) return <Badge label="Ẩn theo cấp 1" tone="warning" />;
  return null;
}

/** Một dòng của cây (cấp 1 hoặc cấp 2) */
function CategoryRow({
  c,
  level,
  open,
  childCount = 0,
  parentHidden,
  onToggle,
  onMenu,
}: {
  c: AdminCategory;
  level: 1 | 2;
  open?: boolean;
  childCount?: number;
  parentHidden?: boolean;
  onToggle?: () => void;
  onMenu: () => void;
}) {
  return (
    <Pressable
      onPress={level === 1 ? onToggle : onMenu}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        paddingLeft: level === 1 ? 12 : 40,
      }}
    >
      {level === 1 ? (
        <>
          <Ionicons
            name={open ? 'chevron-down' : 'chevron-forward'}
            size={16}
            color={colors.muted}
          />
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: radius.card,
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              backgroundColor: c.hidden ? colors.neutralSoft : colors.primarySoft,
            }}
          >
            {c.imageUrl ? (
              <Image
                source={{ uri: c.imageUrl }}
                style={{ width: '100%', height: '100%' }}
                contentFit="contain"
              />
            ) : (
              <Ionicons
                name={(c.icon && CATEGORY_ICONS[c.icon]) || 'grid-outline'}
                size={18}
                color={c.hidden ? colors.muted : colors.primary}
              />
            )}
          </View>
        </>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T bold={level === 1} color={c.hidden ? colors.muted : undefined} numberOfLines={1}>
          {c.name}
          {level === 1 ? ` (${childCount})` : ''}
        </T>
        <T variant="caption">
          {formatNumber(c.productCount)} sản phẩm · thứ tự {c.sort} · /{c.slug}
        </T>
        <HiddenBadge c={c} parentHidden={parentHidden} />
      </View>
      <Pressable onPress={onMenu} hitSlop={10} style={{ padding: 4 }}>
        <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

/** Thêm / sửa danh mục */
function CategoryForm({
  editing,
  roots,
  onClose,
  onSaved,
}: {
  editing: Editing;
  roots: AdminCategory[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const cat = editing?.mode === 'edit' ? editing.category : null;
  const childCount = cat ? (roots.find((r) => r.id === cat.id)?.children?.length ?? 0) : 0;
  const initialParent =
    editing?.mode === 'create' ? (editing.parentId ?? '') : (cat?.parentId ?? '');

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [parentId, setParentId] = useState('');
  const [icon, setIcon] = useState<string | null>(null);
  const [sort, setSort] = useState('10');
  const [hidden, setHidden] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    // Thứ tự gợi ý: sau mục cuối cùng cùng cấp
    const siblings =
      editing.mode === 'create'
        ? editing.parentId
          ? (roots.find((r) => r.id === editing.parentId)?.children ?? [])
          : roots
        : [];
    const nextSort = siblings.length ? Math.max(...siblings.map((s) => s.sort)) + 10 : 10;
    setName(cat?.name ?? '');
    setSlug(cat?.slug ?? '');
    setParentId(initialParent);
    setIcon(cat?.icon ?? null);
    setSort(String(cat?.sort ?? Math.min(nextSort, 9999)));
    setHidden(cat?.hidden ?? false);
    setImageUrl(cat?.imageUrl ?? null);
    setErrors({});
    // Sửa: không tự đổi slug theo tên (slug đang dùng trên đường dẫn)
    setSlugTouched(!!cat);
    // chỉ điền lại khi mở bảng mới
  }, [editing]);

  const isRoot = parentId === '';
  const parentName = roots.find((r) => r.id === initialParent)?.name;

  function validate() {
    const e: Record<string, string> = {};
    const n = name.trim().length;
    if (!n) e.name = 'Vui lòng nhập tên danh mục.';
    else if (n > 60) e.name = 'Tên danh mục tối đa 60 ký tự.';
    const s = slug.trim();
    if (!s) e.slug = 'Vui lòng nhập slug.';
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))
      e.slug = 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch nối, ví dụ dien-thoai.';
    if (!/^\d{1,4}$/.test(sort.trim())) e.sort = 'Thứ tự là số nguyên từ 0 đến 9999.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    const common = {
      name: name.trim(),
      slug: slug.trim(),
      sort: Number(sort),
      ...(isRoot ? { icon, imageUrl } : {}),
    };
    setBusy(true);
    try {
      if (!cat) {
        await api(PATH, { method: 'POST', body: { ...common, parentId: parentId || null } });
        notify(`Đã thêm danh mục "${common.name}".`);
      } else {
        const newParent = parentId || null;
        await api(`${PATH}/${cat.id}`, {
          method: 'PATCH',
          body: {
            ...common,
            hidden,
            ...(newParent !== cat.parentId ? { parentId: newParent } : {}),
          },
        });
        notify(`Đã lưu danh mục "${common.name}".`);
      }
      await onSaved();
      onClose();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'SLUG_TAKEN') return setErrors({ slug: e.message });
        if (['INVALID_PARENT', 'CATEGORY_HAS_CHILDREN', 'CATEGORY_IN_USE'].includes(e.code))
          return setErrors({ parentId: e.message });
        if (Object.keys(e.fields).length) return setErrors(e.fields);
      }
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  const title = !editing
    ? ''
    : cat
      ? `Sửa danh mục "${cat.name}"`
      : initialParent
        ? `Thêm danh mục con của "${parentName ?? ''}"`
        : 'Thêm danh mục cấp 1';

  const parentOptions = [
    { value: '', label: 'Không (là danh mục cấp 1)' },
    ...roots
      .filter((r) => r.id !== cat?.id)
      .map((r) => ({ value: r.id, label: `${r.name}${r.hidden ? ' (đang ẩn)' : ''}` })),
  ];
  const parentLocked = !cat || (!cat.parentId && childCount > 0);

  return (
    <Sheet
      visible={!!editing}
      onClose={() => !busy && onClose()}
      title={title}
      footer={
        <Button
          title={cat ? 'Lưu' : 'Thêm danh mục'}
          loading={busy}
          disabled={uploading}
          onPress={submit}
        />
      }
    >
      <View style={{ gap: 12 }}>
        <T variant="caption">
          {isRoot
            ? 'Danh mục cấp 1 là ngành hàng trên thanh danh mục, có icon riêng.'
            : 'Sản phẩm gắn vào danh mục cấp 2.'}
        </T>
        <Field
          label="Tên danh mục *"
          value={name}
          maxLength={60}
          placeholder={isRoot ? 'Ví dụ: Điện thoại' : 'Ví dụ: Ốp lưng'}
          error={errors.name}
          onChangeText={(v) => {
            setName(v);
            if (!slugTouched) setSlug(slugify(v));
          }}
        />
        <Field
          label="Slug (đường dẫn) *"
          value={slug}
          maxLength={80}
          autoCapitalize="none"
          error={errors.slug}
          hint={
            cat
              ? 'Đổi slug thì đường dẫn cũ /danh-muc/… không mở được nữa.'
              : 'Tự tạo từ tên, sửa được. Chữ thường không dấu, số, dấu gạch nối.'
          }
          onChangeText={(v) => {
            setSlug(v);
            setSlugTouched(true);
          }}
        />
        {cat || initialParent ? (
          <View style={{ gap: 4 }}>
            <SelectField
              label="Thuộc danh mục cấp 1"
              value={parentId}
              options={parentOptions.filter(
                (o) => !(o.value === '' && !!cat?.parentId && cat.productCount > 0),
              )}
              onChange={setParentId}
              disabled={parentLocked}
              error={errors.parentId}
            />
            {cat ? (
              <T variant="caption">
                {!cat.parentId && childCount > 0
                  ? 'Danh mục đang có danh mục con nên phải giữ ở cấp 1.'
                  : cat.parentId && cat.productCount > 0
                    ? 'Danh mục đã có sản phẩm: chuyển được sang cấp 1 khác, không thành cấp 1.'
                    : 'Chuyển sang danh mục cấp 1 khác, hoặc chọn "Không" để thành cấp 1.'}
              </T>
            ) : null}
          </View>
        ) : null}

        {isRoot ? (
          <View style={{ gap: 6 }}>
            <T variant="label">Icon</T>
            <Row wrap gap={6}>
              {Object.entries(CATEGORY_ICONS).map(([key, ion]) => {
                const active = icon === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setIcon(active ? null : key)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: radius.sm,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: active ? colors.primary : colors.card,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Ionicons
                      name={ion}
                      size={20}
                      color={active ? colors.onPrimary : colors.text}
                    />
                  </Pressable>
                );
              })}
            </Row>
            <T variant="caption">Hiện trên thanh danh mục và mega menu. Bấm lại để bỏ chọn.</T>
          </View>
        ) : null}

        {isRoot ? (
          <CategoryImageField
            value={imageUrl}
            onChange={setImageUrl}
            onBusy={setUploading}
            error={errors.imageUrl}
          />
        ) : null}

        <Field
          label="Thứ tự"
          value={sort}
          keyboardType="number-pad"
          error={errors.sort}
          hint="Số nhỏ đứng trước (0–9999)."
          onChangeText={setSort}
        />

        {cat ? (
          <Row between>
            <View style={{ flex: 1 }}>
              <T>{hidden ? 'Đang ẩn' : 'Hiện trên sàn'}</T>
              <T variant="caption">Ẩn: sản phẩm đã gắn vẫn bán bình thường.</T>
            </View>
            <Switch
              value={!hidden}
              onValueChange={(v) => setHidden(!v)}
              trackColor={{ true: colors.primary }}
            />
          </Row>
        ) : null}
      </View>
    </Sheet>
  );
}

/** Ảnh ô "Mua theo danh mục" ở trang chủ (chỉ danh mục cấp 1): tải lên ngay khi chọn, không có ảnh thì hiện icon */
function CategoryImageField({
  value,
  onChange,
  onBusy,
  error,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  onBusy: (busy: boolean) => void;
  error?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [uploadErr, setUploadErr] = useState('');
  const working = (b: boolean) => {
    setBusy(b);
    onBusy(b);
  };
  async function pick() {
    const [asset] = await pickImages(1);
    if (!asset) return;
    const err = checkImage(asset, LIMITS.shopLogoMaxMb);
    if (err) return setUploadErr(err);
    setUploadErr('');
    working(true);
    try {
      const { url } = await uploadImage<{ url: string }>(
        `${API.market}/uploads/catalog-image`,
        asset,
      );
      onChange(url);
    } catch (e) {
      setUploadErr(uploadError(e, LIMITS.shopLogoMaxMb));
    } finally {
      working(false);
    }
  }
  const message = uploadErr || error;
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">Ảnh ở trang chủ</T>
      <View
        style={{
          width: 160,
          aspectRatio: 4 / 3,
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: message ? colors.danger : colors.border,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {value ? (
          <Image
            source={{ uri: value }}
            style={{ width: '100%', height: '100%' }}
            contentFit="contain"
          />
        ) : (
          <Ionicons name="image-outline" size={32} color={colors.faint} />
        )}
      </View>
      <Row>
        <Button
          small
          variant="secondary"
          icon="camera-outline"
          title={value ? 'Đổi ảnh' : 'Chọn ảnh'}
          loading={busy}
          onPress={() => void pick()}
        />
        {value ? (
          <Button
            small
            variant="ghost"
            icon="trash-outline"
            title="Bỏ ảnh"
            disabled={busy}
            onPress={() => onChange(null)}
          />
        ) : null}
      </Row>
      <T variant="caption" color={message ? colors.danger : undefined}>
        {message ||
          `Ô "Mua theo danh mục". Không có ảnh thì hiện icon. JPG, PNG hoặc WebP, tối đa ${LIMITS.shopLogoMaxMb} MB.`}
      </T>
    </View>
  );
}
