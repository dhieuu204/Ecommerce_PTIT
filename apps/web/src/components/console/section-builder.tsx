import {
  IconArrowDown,
  IconArrowUp,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconLayoutGridAdd,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconRestore,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { ProductPicker, SellerProductPicker, ShopPicker } from '@/components/console/entity-picker';
import { FormField, inputClass, nativeSelectClass } from '@/components/console/form-field';
import { ImageUpload } from '@/components/console/image-upload';
import { RichTextEditor } from '@/components/console/rich-text-editor';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useCategories } from '@/hooks/use-catalog';
import { API, api, ApiError } from '@/lib/api';
import type { ProductSort, SellerGroup } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import {
  SECTION_INFO,
  SHOP_SECTION_INFO,
  type AdminSection,
  type SectionConfig,
  type SectionImage,
  type SectionType,
} from '@/lib/section-types';
import { cn } from '@/lib/utils';

/** Trang đang dựng: trang chủ (admin) hay trang shop của mình (seller) */
interface Scope {
  path: string;
  /** Chữ trong câu, ví dụ "trang chủ" */
  noun: string;
  info: typeof SHOP_SECTION_INFO;
  upload: 'banner-image' | 'shop-page-image';
  shop: boolean;
}

const HOME: Scope = {
  path: `${API.market}/admin/home-sections`,
  noun: 'trang chủ',
  info: SECTION_INFO,
  upload: 'banner-image',
  shop: false,
};
const SHOP: Scope = {
  path: `${API.market}/shops/me/sections`,
  noun: 'trang shop',
  info: SHOP_SECTION_INFO,
  upload: 'shop-page-image',
  shop: true,
};
const ScopeContext = createContext<Scope>(HOME);
const useScope = () => useContext(ScopeContext);

const SORTS: Array<[ProductSort, string]> = [
  ['best_selling', 'Bán chạy'],
  ['newest', 'Mới nhất'],
  ['rating', 'Đánh giá cao'],
  ['price_asc', 'Giá thấp đến cao'],
  ['price_desc', 'Giá cao đến thấp'],
];

type Editing = { type: SectionType; section: AdminSection | null } | null;

/** Dựng một trang bằng khối: thêm, sửa, xếp, ẩn, xóa (trang chủ ADM-04, trang shop SHP-08) */
export function SectionBuilder({
  scope: kind,
  crumbs,
  title,
  texts,
  viewTo,
  publicKey,
}: {
  scope: 'home' | 'shop';
  crumbs: Array<{ label: string; to?: string }>;
  title: string;
  /** Câu dưới tiêu đề khi đã / chưa tùy chỉnh */
  texts: { customized?: string; original: string };
  /** Trang công khai để mở xem */
  viewTo: string;
  /** Khóa dữ liệu của trang công khai, tải lại sau khi sửa */
  publicKey: readonly unknown[];
}) {
  const scope = kind === 'home' ? HOME : SHOP;
  const PATH = scope.path;
  const KEY = ['sections', kind] as const;
  const qc = useQueryClient();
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
      qc.invalidateQueries({ queryKey: publicKey }),
    ]);

  async function run(work: () => Promise<unknown>, message?: string): Promise<boolean> {
    setBusy(true);
    try {
      await work();
      if (message) toast.success(message);
      return true;
    } catch (e) {
      showApiError(e);
      return false;
    } finally {
      // Lỗi do người khác vừa sửa thì cũng cần bản mới
      await refresh();
      setBusy(false);
    }
  }

  const sections = list.data?.sections ?? [];
  const customized = list.data?.customized ?? false;

  const move = (i: number, by: -1 | 1) => {
    const ids = sections.map((s) => s.id!);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    void run(() => api(`${PATH}/order`, { method: 'PUT', body: { ids } }));
  };

  return (
    <ScopeContext.Provider value={scope}>
      <PageHeader
        crumbs={crumbs}
        title={title}
        description={customized ? texts.customized : texts.original}
        actions={
          <>
            <Button asChild variant="outline" className="h-10 rounded-lg">
              <Link to={viewTo} target="_blank">
                <IconExternalLink /> Xem
              </Link>
            </Button>
            {customized ? (
              <Button
                className="h-10 rounded-lg px-5"
                disabled={busy}
                onClick={() => setAdding(true)}
              >
                <IconPlus /> Thêm khối
              </Button>
            ) : (
              <Button
                className="h-10 rounded-lg px-5"
                disabled={busy || list.isPending}
                onClick={() =>
                  void run(
                    () => api(`${PATH}/customize`, { method: 'POST' }),
                    'Bạn có thể sửa từng khối.',
                  )
                }
              >
                {busy ? <IconLoader2 className="animate-spin" /> : <IconLayoutGridAdd />} Bắt đầu
                tùy chỉnh
              </Button>
            )}
          </>
        }
      />

      <div className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        {list.isPending ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : (
          <ol className="divide-y">
            {sections.map((s, i) => {
              const info = scope.info[s.type] ?? UNKNOWN;
              return (
                <li
                  key={s.id ?? i}
                  className={cn(
                    'flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-5',
                    s.hidden && 'bg-ivory/60',
                  )}
                >
                  <span className="w-6 shrink-0 text-center text-sm text-muted-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1 basis-52">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{s.title ?? info.label}</span>
                      {s.hidden && <StatusBadge tone="neutral">Đã ẩn</StatusBadge>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.title ? `${info.label}. ` : ''}
                      {info.text}
                    </div>
                  </div>
                  {customized && (
                    <div className="flex items-center gap-0.5">
                      <RowButton
                        label={`Đưa ${info.label} lên`}
                        icon={IconArrowUp}
                        disabled={busy || i === 0}
                        onClick={() => move(i, -1)}
                      />
                      <RowButton
                        label={`Đưa ${info.label} xuống`}
                        icon={IconArrowDown}
                        disabled={busy || i === sections.length - 1}
                        onClick={() => move(i, 1)}
                      />
                      <RowButton
                        label={s.hidden ? `Hiện ${info.label}` : `Ẩn ${info.label}`}
                        icon={s.hidden ? IconEye : IconEyeOff}
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              api(`${PATH}/${s.id}`, {
                                method: 'PATCH',
                                body: { hidden: !s.hidden },
                              }),
                            s.hidden ? 'Đã hiện khối.' : 'Đã ẩn khối.',
                          )
                        }
                      />
                      {info.editable && (
                        <RowButton
                          label={`Sửa ${info.label}`}
                          icon={IconPencil}
                          disabled={busy}
                          onClick={() => setEditing({ type: s.type, section: s })}
                        />
                      )}
                      <RowButton
                        label={`Xóa ${info.label}`}
                        icon={IconTrash}
                        danger
                        disabled={busy || sections.length === 1}
                        onClick={() => setConfirm(s)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {customized && (
        <Button
          variant="ghost"
          className="mt-3 rounded-lg text-ink/70"
          disabled={busy}
          onClick={() => setConfirm('reset')}
        >
          <IconRestore /> Về bố cục mặc định
        </Button>
      )}

      <AddDialog
        open={adding}
        used={sections.map((s) => s.type)}
        onClose={() => setAdding(false)}
        onPick={(type) => {
          setAdding(false);
          if (scope.info[type]?.editable) setEditing({ type, section: null });
          else {
            void run(() => api(PATH, { method: 'POST', body: { type } }), 'Đã thêm khối ở cuối.');
          }
        }}
      />
      <SectionDialog editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <Dialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {confirm === 'reset' ? 'Về bố cục mặc định?' : 'Xóa khối này?'}
            </DialogTitle>
            <DialogDescription>
              {confirm === 'reset'
                ? `Mọi khối bạn đã thêm và sửa sẽ bị bỏ.${scope.shop ? '' : ' Bố cục cũ vẫn xem lại được trong nhật ký.'}`
                : 'Muốn dùng lại sau này thì hãy ẩn thay vì xóa.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                const ok =
                  confirm === 'reset'
                    ? await run(
                        () => api(`${PATH}/reset`, { method: 'POST' }),
                        'Đã về bố cục mặc định.',
                      )
                    : await run(
                        () => api(`${PATH}/${confirm!.id}`, { method: 'DELETE' }),
                        'Đã xóa khối.',
                      );
                if (ok) setConfirm(null);
              }}
            >
              {busy && <IconLoader2 className="animate-spin" />}
              {confirm === 'reset' ? 'Về mặc định' : 'Xóa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScopeContext.Provider>
  );
}

/** Khối mà bản web đang mở chưa biết */
const UNKNOWN = { label: 'Khối', text: '', titled: false, single: false, editable: false };

function RowButton({
  label,
  icon: Icon,
  danger,
  disabled,
  onClick,
}: {
  label: string;
  icon: React.ComponentType;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className={cn('rounded-full', danger && 'text-destructive hover:text-destructive')}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon />
    </Button>
  );
}

/** Chọn loại khối để thêm */
function AddDialog({
  open,
  used,
  onClose,
  onPick,
}: {
  open: boolean;
  used: SectionType[];
  onClose: () => void;
  onPick: (type: SectionType) => void;
}) {
  const { info: infos, noun } = useScope();
  const TYPES = Object.keys(infos) as SectionType[];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="text-charcoal">Thêm khối</DialogTitle>
          <DialogDescription>Khối mới nằm cuối trang, bạn đưa lên sau.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {TYPES.map((type) => {
            const info = infos[type]!;
            const taken = info.single && used.includes(type);
            return (
              <button
                key={type}
                type="button"
                disabled={taken}
                onClick={() => onPick(type)}
                className="rounded-xl border border-ink/10 p-3.5 text-left transition enabled:hover:border-navy enabled:hover:bg-champagne-50 disabled:opacity-50"
              >
                <span className="block text-sm font-semibold text-charcoal">{info.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {taken ? `${noun[0]!.toUpperCase()}${noun.slice(1)} đã có khối này.` : info.text}
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Thêm / sửa một khối: tiêu đề và cấu hình theo loại */
function SectionDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [title, setTitle] = useState('');
  const [config, setConfig] = useState<SectionConfig>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { path: PATH, info: infos } = useScope();

  useEffect(() => {
    if (!editing) return;
    setTitle(editing.section?.title ?? '');
    setConfig(
      editing.section?.config ?? (editing.type === 'IMAGES' ? { images: [EMPTY_IMAGE] } : {}),
    );
    setErrors({});
  }, [editing]);

  if (!editing) return null;
  const { type, section } = editing;
  const info = infos[type] ?? UNKNOWN;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const body = { ...(info.titled ? { title: title.trim() || null } : {}), config };
      if (section) await api(`${PATH}/${section.id}`, { method: 'PATCH', body });
      else await api(PATH, { method: 'POST', body: { type, ...body } });
      await onSaved();
      toast.success(section ? 'Đã lưu khối.' : 'Đã thêm khối ở cuối.');
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) setErrors(err.fields);
      else showApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && !uploading && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <form onSubmit={(e) => void save(e)} noValidate className="space-y-5">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {section ? 'Sửa' : 'Thêm'} khối {info.label.toLowerCase()}
            </DialogTitle>
            <DialogDescription>{info.text}</DialogDescription>
          </DialogHeader>
          {info.titled && (
            <FormField label="Tiêu đề" htmlFor="sec-title" error={errors.title}>
              <Input
                id="sec-title"
                value={title}
                maxLength={100}
                className={inputClass}
                onChange={(e) => setTitle(e.target.value)}
              />
            </FormField>
          )}
          <ConfigFields
            type={type}
            config={config}
            errors={errors}
            onChange={(patch) => setConfig((c) => ({ ...c, ...patch }))}
            onBusy={setUploading}
          />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy || uploading} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" className="min-w-28" disabled={busy || uploading}>
              {busy && <IconLoader2 className="animate-spin" />}
              {section ? 'Lưu' : 'Thêm khối'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY_IMAGE: SectionImage = { imageUrl: '', alt: '', link: '/' };

interface FieldsProps {
  config: SectionConfig;
  errors: Record<string, string>;
  onChange: (patch: Partial<SectionConfig>) => void;
  onBusy: (busy: boolean) => void;
}

function ConfigFields({ type, ...p }: FieldsProps & { type: SectionType }) {
  const { shop } = useScope();
  switch (type) {
    case 'SHOPS':
      return <ShopsFields {...p} />;
    case 'SPOTLIGHT':
      return (
        <FormField
          label="Sản phẩm"
          error={p.errors['config.productId']}
          hint="Để trống thì lấy hàng bán chạy có nhiều màu."
        >
          <ProductPicker
            ids={p.config.productId ? [p.config.productId] : []}
            max={1}
            onChange={(ids) => p.onChange({ productId: ids[0] ?? null })}
          />
        </FormField>
      );
    case 'PRODUCTS':
      return (
        <>
          {shop ? <ShopSourceFields {...p} /> : <SourceFields {...p} max={20} sortable />}
          <FormField label="Số hàng trên máy tính" htmlFor="sec-rows">
            <select
              id="sec-rows"
              className={nativeSelectClass}
              value={p.config.rows ?? 1}
              onChange={(e) => p.onChange({ rows: Number(e.target.value) as 1 | 2 })}
            >
              <option value={1}>1 hàng (5 sản phẩm)</option>
              <option value={2}>2 hàng (10 sản phẩm)</option>
            </select>
          </FormField>
        </>
      );
    case 'PROMO_PRODUCTS':
      return (
        <>
          <SourceFields {...p} max={4} />
          <div className="rounded-xl bg-ivory p-4">
            <div className="mb-3 text-sm font-semibold text-charcoal">Ô quảng cáo</div>
            <div className="space-y-4">
              <FormField
                label="Ảnh"
                error={p.errors['config.imageUrl']}
                hint="Để trống thì dùng Ảnh ô quảng cáo ở trang Banner."
              >
                <ImageUpload
                  value={p.config.imageUrl ?? ''}
                  onChange={(imageUrl) => p.onChange({ imageUrl: imageUrl || null })}
                  onBusy={p.onBusy}
                  aspect="aspect-[16/9]"
                  removable
                />
              </FormField>
              <TextInput
                id="sec-heading"
                label="Chữ lớn"
                hint="Để trống thì ghi tên danh mục."
                max={60}
                value={p.config.heading}
                error={p.errors['config.heading']}
                onChange={(heading) => p.onChange({ heading })}
              />
              <TextInput
                id="sec-text"
                label="Dòng mô tả"
                max={150}
                value={p.config.text}
                error={p.errors['config.text']}
                onChange={(text) => p.onChange({ text })}
              />
              <TextInput
                id="sec-link"
                label="Trang mở khi bấm"
                hint="Để trống thì mở danh mục."
                max={300}
                value={p.config.link}
                error={p.errors['config.link']}
                onChange={(link) => p.onChange({ link })}
              />
            </div>
          </div>
        </>
      );
    case 'IMAGES':
      return <ImagesFields {...p} />;
    case 'TEXT':
      return (
        <FormField
          label="Nội dung"
          htmlFor="sec-content"
          required
          error={p.errors['config.content']}
        >
          <RichTextEditor
            id="sec-content"
            value={p.config.content ?? ''}
            onChange={(content) => p.onChange({ content })}
            maxLength={5000}
            rows={10}
            invalid={!!p.errors['config.content']}
          />
        </FormField>
      );
    default:
      return null;
  }
}

function TextInput({
  id,
  label,
  hint,
  max,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  max: number;
  value: string | null | undefined;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <FormField label={label} htmlFor={id} hint={hint} error={error}>
      <Input
        id={id}
        value={value ?? ''}
        maxLength={max}
        aria-invalid={!!error}
        className={inputClass}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
}

/** Chọn nguồn: tự động hay tự chọn */
function ModeSwitch({
  manual,
  autoLabel,
  onChange,
}: {
  manual: boolean;
  autoLabel: string;
  onChange: (manual: boolean) => void;
}) {
  return (
    <div className="flex w-fit rounded-lg bg-ivory p-1 text-sm" role="radiogroup">
      {[false, true].map((m) => (
        <button
          key={String(m)}
          type="button"
          role="radio"
          aria-checked={manual === m}
          onClick={() => onChange(m)}
          className={cn(
            'rounded-md px-3 py-1.5 transition',
            manual === m ? 'bg-white font-medium text-navy shadow-sm' : 'text-ink/60',
          )}
        >
          {m ? 'Tự chọn' : autoLabel}
        </button>
      ))}
    </div>
  );
}

function ShopsFields({ config, errors, onChange }: FieldsProps) {
  const [manual, setManual] = useState(!!config.shopIds?.length);
  return (
    <>
      <ModeSwitch
        manual={manual}
        autoLabel="Shop bán chạy"
        onChange={(m) => {
          setManual(m);
          if (!m) onChange({ shopIds: undefined });
        }}
      />
      {manual ? (
        <FormField label="Shop" error={errors['config.shopIds']}>
          <ShopPicker
            ids={config.shopIds ?? []}
            max={20}
            onChange={(shopIds) => onChange({ shopIds })}
          />
        </FormField>
      ) : (
        <FormField label="Số shop" htmlFor="sec-limit" error={errors['config.limit']}>
          <Input
            id="sec-limit"
            type="number"
            min={2}
            max={20}
            value={config.limit ?? 10}
            className={inputClass}
            onChange={(e) => onChange({ limit: Number(e.target.value) })}
          />
        </FormField>
      )}
    </>
  );
}

function SourceFields({
  config,
  errors,
  onChange,
  max,
  sortable,
  auto,
}: FieldsProps & {
  max: number;
  sortable?: boolean;
  /** Chỉ phần tự động theo danh mục, không có nút chuyển sang tự chọn */
  auto?: boolean;
}) {
  const [manual, setManual] = useState(!!config.productIds?.length);
  const categories = useCategories();
  return (
    <>
      {!auto && (
        <ModeSwitch
          manual={manual}
          autoLabel="Theo danh mục"
          onChange={(m) => {
            setManual(m);
            if (!m) onChange({ productIds: undefined });
          }}
        />
      )}
      {!auto && manual && (
        <FormField label="Sản phẩm" error={errors['config.productIds']}>
          <ProductPicker
            ids={config.productIds ?? []}
            max={max}
            onChange={(productIds) => onChange({ productIds })}
          />
        </FormField>
      )}
      {(auto || !manual) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Danh mục" htmlFor="sec-category" error={errors['config.categoryId']}>
            <select
              id="sec-category"
              className={nativeSelectClass}
              value={config.categoryId ?? ''}
              onChange={(e) => onChange({ categoryId: e.target.value || null })}
            >
              <option value="">Mọi danh mục</option>
              {categories.data?.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  <option value={c.id}>Cả {c.name}</option>
                  {c.children?.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </FormField>
          {sortable && (
            <FormField label="Sắp xếp" htmlFor="sec-sort" error={errors['config.sort']}>
              <select
                id="sec-sort"
                className={nativeSelectClass}
                value={config.sort ?? 'best_selling'}
                onChange={(e) => onChange({ sort: e.target.value as ProductSort })}
              >
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
          )}
        </div>
      )}
    </>
  );
}

type ShopSource = 'auto' | 'pinned' | 'group' | 'manual';
const SHOP_SOURCES: Array<[ShopSource, string]> = [
  ['auto', 'Theo danh mục'],
  ['pinned', 'Hàng ghim'],
  ['group', 'Nhóm hàng'],
  ['manual', 'Tự chọn'],
];

/** Nguồn hàng của khối sản phẩm ở trang shop (SHP-08) */
function ShopSourceFields({ config, errors, onChange }: FieldsProps) {
  const [source, setSource] = useState<ShopSource>(
    config.productIds?.length
      ? 'manual'
      : config.groupId
        ? 'group'
        : config.pinned
          ? 'pinned'
          : 'auto',
  );
  const groups = useQuery({
    queryKey: ['seller', 'groups'],
    queryFn: () => api<SellerGroup[]>(`${API.market}/shops/me/groups`),
    enabled: source === 'group',
  });
  return (
    <>
      <div className="flex w-fit flex-wrap rounded-lg bg-ivory p-1 text-sm" role="radiogroup">
        {SHOP_SOURCES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={source === value}
            onClick={() => {
              setSource(value);
              onChange({
                productIds: undefined,
                groupId: undefined,
                pinned: value === 'pinned' ? true : undefined,
              });
            }}
            className={cn(
              'rounded-md px-3 py-1.5 transition',
              source === value ? 'bg-white font-medium text-navy shadow-sm' : 'text-ink/60',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {source === 'auto' && (
        <SourceFields
          config={config}
          errors={errors}
          onChange={onChange}
          onBusy={() => {}}
          max={20}
          sortable
          auto
        />
      )}
      {source === 'pinned' && (
        <p className="text-sm text-muted-foreground">
          Các sản phẩm bạn ghim ở trang Sản phẩm, ghim sau đứng trước.
        </p>
      )}
      {source === 'group' && (
        <FormField label="Nhóm hàng" htmlFor="sec-group" required error={errors['config.groupId']}>
          <select
            id="sec-group"
            className={nativeSelectClass}
            value={config.groupId ?? ''}
            disabled={groups.isPending}
            onChange={(e) => onChange({ groupId: e.target.value || undefined })}
          >
            <option value="">Chọn nhóm</option>
            {groups.data?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.products.length})
              </option>
            ))}
          </select>
        </FormField>
      )}
      {source === 'manual' && (
        <FormField label="Sản phẩm" error={errors['config.productIds']}>
          <SellerProductPicker
            ids={config.productIds ?? []}
            max={20}
            onChange={(productIds) => onChange({ productIds })}
          />
        </FormField>
      )}
    </>
  );
}

function ImagesFields({ config, errors, onChange, onBusy }: FieldsProps) {
  const { upload } = useScope();
  const images = config.images ?? [];
  const set = (i: number, patch: Partial<SectionImage>) =>
    onChange({ images: images.map((img, j) => (j === i ? { ...img, ...patch } : img)) });
  return (
    <div className="space-y-3">
      {images.map((img, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-ink/10 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-charcoal">Ảnh {i + 1}</span>
            {images.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-lg text-ink/70"
                onClick={() => onChange({ images: images.filter((_, j) => j !== i) })}
              >
                <IconTrash /> Bỏ
              </Button>
            )}
          </div>
          <FormField label="Ảnh" required error={errors[`config.images.${i}.imageUrl`]}>
            <ImageUpload
              value={img.imageUrl}
              onChange={(imageUrl) => set(i, { imageUrl })}
              onBusy={onBusy}
              endpoint={upload}
              aspect={images.length === 1 ? 'aspect-[16/5]' : 'aspect-[23/10]'}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput
              id={`img-alt-${i}`}
              label="Mô tả ảnh"
              max={150}
              value={img.alt}
              error={errors[`config.images.${i}.alt`]}
              onChange={(alt) => set(i, { alt })}
            />
            <TextInput
              id={`img-link-${i}`}
              label="Trang mở khi bấm"
              max={300}
              value={img.link}
              error={errors[`config.images.${i}.link`]}
              onChange={(link) => set(i, { link })}
            />
          </div>
        </div>
      ))}
      {errors['config.images'] && (
        <p className="text-xs text-destructive">{errors['config.images']}</p>
      )}
      {images.length < 4 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg"
          onClick={() => onChange({ images: [...images, EMPTY_IMAGE] })}
        >
          <IconPlus /> Thêm ảnh
        </Button>
      )}
    </div>
  );
}
