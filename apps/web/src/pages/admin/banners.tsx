import {
  IconCamera,
  IconEye,
  IconEyeOff,
  IconLoader2,
  IconPencil,
  IconPhoto,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import {
  FormField,
  inputClass,
  nativeSelectClass,
  SectionCard,
} from '@/components/console/form-field';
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
import { type AdminBanner, BANNERS_KEY, type BannerSlot } from '@/hooks/use-banners';
import { API, api } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { LIMITS } from '@/lib/limits';
import { cn } from '@/lib/utils';

const ADMIN_BANNERS_KEY = ['admin', 'banners'] as const;
const PATH = `${API.market}/admin/banners`;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Các chỗ hiện banner, số banner trang chủ hiện được ở mỗi chỗ (khớp SLOT_LIMIT ở marketplace) */
const SLOTS: Array<{
  slot: BannerSlot;
  title: string;
  limit: number;
  description: string;
  aspect: string;
}> = [
  {
    slot: 'HERO',
    title: 'Banner trượt',
    limit: 8,
    description: 'Khung lớn đầu trang chủ, hiện tối đa 8 banner. Ảnh ngang tỉ lệ 23:10.',
    aspect: 'aspect-[23/10]',
  },
  {
    slot: 'SIDE',
    title: 'Hai ô nhỏ bên cạnh',
    limit: 2,
    description: 'Hiện 2 banner đứng đầu. Ảnh ngang tỉ lệ 23:10.',
    aspect: 'aspect-[23/10]',
  },
  {
    slot: 'LAPTOP',
    title: 'Ô quảng cáo laptop',
    limit: 1,
    description: 'Ảnh nền ô bên trái khu laptop, hiện 1 ảnh; chữ trên ô giữ nguyên.',
    aspect: 'aspect-[4/3]',
  },
];

const slotInfo = (slot: BannerSlot) => SLOTS.find((s) => s.slot === slot)!;

type Editing = { slot: BannerSlot; banner: AdminBanner | null } | null;

/**
 * Quản trị › Banner trang chủ (ADM-03, bộ quyền SYSTEM): thêm, sửa, ẩn, xóa banner theo vị trí. Vị trí chưa có
 * banner nào đang hiện thì trang chủ dùng ảnh HK Shop có sẵn.
 */
export function BannersPage() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ADMIN_BANNERS_KEY,
    queryFn: () => api<AdminBanner[]>(PATH),
  });
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AdminBanner | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ADMIN_BANNERS_KEY }),
      queryClient.invalidateQueries({ queryKey: BANNERS_KEY }),
    ]);

  async function toggleHidden(b: AdminBanner) {
    try {
      await api(`${PATH}/${b.id}`, { method: 'PATCH', body: { hidden: !b.hidden } });
      await refresh();
      toast.success(b.hidden ? 'Đã hiện banner.' : 'Đã ẩn banner.');
    } catch (e) {
      showApiError(e);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Hệ thống' }, { label: 'Banner trang chủ' }]}
        title="Banner trang chủ"
        description="Vị trí chưa có banner thì trang chủ dùng ảnh HK Shop có sẵn."
      />

      {list.isError ? (
        <div className="rounded-2xl bg-card">
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        </div>
      ) : (
        <div className="space-y-5">
          {SLOTS.map((s) => {
            const items = (list.data ?? []).filter((b) => b.slot === s.slot);
            const shown = items.filter((b) => !b.hidden).slice(0, s.limit);
            return (
              <SectionCard
                key={s.slot}
                title={s.title}
                description={s.description}
                actions={
                  <Button
                    className="h-10 rounded-lg px-4"
                    disabled={list.isPending}
                    onClick={() => setEditing({ slot: s.slot, banner: null })}
                  >
                    <IconPlus /> Thêm banner
                  </Button>
                }
              >
                {list.isPending ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Skeleton className={cn('rounded-xl', s.aspect)} />
                    <Skeleton className={cn('rounded-xl', s.aspect)} />
                  </div>
                ) : items.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <IconPhoto className="size-5 shrink-0" /> Chưa có banner, đang dùng ảnh HK Shop.
                  </p>
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((b) => (
                      <BannerCard
                        key={b.id}
                        banner={b}
                        aspect={s.aspect}
                        shown={shown.includes(b)}
                        onEdit={() => setEditing({ slot: b.slot, banner: b })}
                        onToggle={() => void toggleHidden(b)}
                        onDelete={() => setDeleting(b)}
                      />
                    ))}
                  </ul>
                )}
              </SectionCard>
            );
          })}
        </div>
      )}

      <BannerDialog
        editing={editing}
        banners={list.data ?? []}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
      <DeleteDialog banner={deleting} onClose={() => setDeleting(null)} onDeleted={refresh} />
    </div>
  );
}

/** Một banner: ảnh, trạng thái, nơi mở tới, các nút thao tác */
function BannerCard({
  banner: b,
  aspect,
  shown,
  onEdit,
  onToggle,
  onDelete,
}: {
  banner: AdminBanner;
  aspect: string;
  shown: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-ink/10">
      <img
        src={b.imageUrl}
        alt={b.alt}
        loading="lazy"
        className={cn('w-full bg-ivory object-cover', aspect, b.hidden && 'opacity-40')}
      />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-sm font-medium break-words text-ink">{b.alt}</span>
          <StatusBadge tone={b.hidden ? 'neutral' : shown ? 'success' : 'pending'}>
            {b.hidden ? 'Đã ẩn' : shown ? 'Đang hiện' : 'Hết chỗ'}
          </StatusBadge>
        </div>
        <div className="truncate font-mono text-xs text-muted-foreground">{b.link}</div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground tabular-nums">Thứ tự {b.sort}</span>
          <span className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              className="rounded-full"
              aria-label={`${b.hidden ? 'Hiện' : 'Ẩn'} banner ${b.alt}`}
              onClick={onToggle}
            >
              {b.hidden ? <IconEye /> : <IconEyeOff />}
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="rounded-full"
              aria-label={`Sửa banner ${b.alt}`}
              onClick={onEdit}
            >
              <IconPencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="rounded-full text-destructive hover:text-destructive"
              aria-label={`Xóa banner ${b.alt}`}
              onClick={onDelete}
            >
              <IconTrash />
            </Button>
          </span>
        </div>
      </div>
    </li>
  );
}

interface FormValues {
  slot: BannerSlot;
  alt: string;
  link: string;
  sort: string;
}

/** Thêm / sửa banner: ảnh tải lên ngay khi chọn, bấm Lưu mới ghi banner */
function BannerDialog({
  editing,
  banners,
  onClose,
  onSaved,
}: {
  editing: Editing;
  banners: AdminBanner[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const banner = editing?.banner ?? null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState('');
  const [uploading, setUploading] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    mode: 'onTouched',
    defaultValues: { slot: 'HERO', alt: '', link: '/', sort: '10' },
  });

  useEffect(() => {
    if (!editing) return;
    // Thứ tự gợi ý: sau banner cuối cùng cùng vị trí
    const sorts = banners.filter((b) => b.slot === editing.slot).map((b) => b.sort);
    const next = sorts.length ? Math.max(...sorts) + 10 : 10;
    reset({
      slot: editing.slot,
      alt: banner?.alt ?? '',
      link: banner?.link ?? '/',
      sort: String(banner?.sort ?? Math.min(next, 9999)),
    });
    setImageUrl(banner?.imageUrl ?? '');
    setImageError('');
    // chỉ điền lại khi mở cửa sổ mới
  }, [editing]);

  async function onPick(file: File | undefined) {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setImageError('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > LIMITS.bannerMaxMb * 1024 * 1024) {
      setImageError(`Ảnh tối đa ${LIMITS.bannerMaxMb} MB.`);
      return;
    }
    setUploading(true);
    setImageError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { url } = await api<{ url: string }>(`${API.market}/uploads/banner-image`, {
        method: 'POST',
        formData,
      });
      setImageUrl(url);
    } catch (e) {
      showApiError(e);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function onSubmit(f: FormValues) {
    if (!imageUrl) {
      setImageError('Vui lòng tải ảnh banner.');
      return;
    }
    const body = {
      slot: f.slot,
      imageUrl,
      alt: f.alt.trim(),
      link: f.link.trim(),
      sort: Number(f.sort),
    };
    try {
      if (banner) await api(`${PATH}/${banner.id}`, { method: 'PATCH', body });
      else await api(PATH, { method: 'POST', body });
      await onSaved();
      toast.success(banner ? 'Đã lưu banner.' : 'Đã thêm banner.');
      onClose();
    } catch (e) {
      showApiError(e, setError);
    }
  }

  const aspect = slotInfo(watch('slot')).aspect;

  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && !isSubmitting && !uploading && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {banner ? 'Sửa banner' : 'Thêm banner'}
            </DialogTitle>
            <DialogDescription>
              Ảnh JPG, PNG hoặc WebP, tối đa {LIMITS.bannerMaxMb} MB. Ảnh khác tỉ lệ khung sẽ bị cắt
              bớt mép.
            </DialogDescription>
          </DialogHeader>

          <FormField label="Ảnh" required error={imageError}>
            <div className="relative overflow-hidden rounded-xl border border-ink/10 bg-ivory">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Ảnh banner đã chọn"
                  className={cn('w-full object-cover', aspect)}
                />
              ) : (
                <div
                  className={cn(
                    'flex w-full items-center justify-center text-muted-foreground',
                    aspect,
                  )}
                >
                  <IconPhoto className="size-8" />
                </div>
              )}
              {uploading && (
                <span className="absolute inset-0 flex items-center justify-center bg-white/70">
                  <IconLoader2 className="size-6 animate-spin text-navy" />
                </span>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={IMAGE_TYPES.join(',')}
              className="hidden"
              onChange={(e) => void onPick(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="outline"
              className="rounded-lg"
              disabled={uploading || isSubmitting}
              onClick={() => fileRef.current?.click()}
            >
              <IconCamera /> {imageUrl ? 'Đổi ảnh' : 'Tải ảnh'}
            </Button>
          </FormField>

          <FormField
            label="Mô tả ảnh"
            htmlFor="b-alt"
            required
            error={errors.alt?.message}
            hint="Chữ in trên banner hoặc tên sản phẩm trong ảnh."
          >
            <Input
              id="b-alt"
              maxLength={150}
              aria-invalid={!!errors.alt}
              className={inputClass}
              {...register('alt', { validate: (v) => !!v.trim() || 'Vui lòng nhập mô tả ảnh.' })}
            />
          </FormField>

          <FormField
            label="Trang mở khi bấm"
            htmlFor="b-link"
            required
            error={errors.link?.message}
            hint="Trang trong sàn, ví dụ /danh-muc/laptop hoặc /tim-kiem?sort=newest."
          >
            <Input
              id="b-link"
              maxLength={300}
              aria-invalid={!!errors.link}
              className={cn(inputClass, 'font-mono text-sm')}
              {...register('link', {
                validate: (v) =>
                  /^\/(?!\/)[^\s\\]*$/.test(v.trim()) ||
                  'Đường dẫn phải là trang trong sàn, bắt đầu bằng một dấu /.',
              })}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Vị trí" htmlFor="b-slot" error={errors.slot?.message}>
              <select id="b-slot" className={nativeSelectClass} {...register('slot')}>
                {SLOTS.map((s) => (
                  <option key={s.slot} value={s.slot}>
                    {s.title}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Thứ tự"
              htmlFor="b-sort"
              error={errors.sort?.message}
              hint="Số nhỏ đứng trước (0–9999)."
            >
              <Input
                id="b-sort"
                inputMode="numeric"
                aria-invalid={!!errors.sort}
                className={cn(inputClass, 'tabular-nums')}
                {...register('sort', {
                  validate: (v) =>
                    /^\d{1,4}$/.test(v.trim()) || 'Thứ tự là số nguyên từ 0 đến 9999.',
                })}
              />
            </FormField>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting || uploading}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button type="submit" className="min-w-28" disabled={isSubmitting || uploading}>
              {isSubmitting && <IconLoader2 className="animate-spin" />}
              {banner ? 'Lưu' : 'Thêm banner'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  banner,
  onClose,
  onDeleted,
}: {
  banner: AdminBanner | null;
  onClose: () => void;
  onDeleted: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!banner) return;
    setBusy(true);
    try {
      await api(`${PATH}/${banner.id}`, { method: 'DELETE' });
      await onDeleted();
      toast.success('Đã xóa banner.');
      onClose();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!banner} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6 text-charcoal">Xóa banner này?</DialogTitle>
          <DialogDescription>
            {banner?.alt}. Muốn dùng lại sau này thì hãy ẩn thay vì xóa.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
            {busy && <IconLoader2 className="animate-spin" />} Xóa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
