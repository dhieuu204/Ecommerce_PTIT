import {
  IconExternalLink,
  IconFileText,
  IconLoader2,
  IconLock,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { FormField, inputClass } from '@/components/console/form-field';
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
import { Switch } from '@/components/ui/switch';
import { API, api, ApiError } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { formatDateTime } from '@/lib/format';
import { slugify } from '@/lib/slug';
import { cn } from '@/lib/utils';

interface AdminPage {
  id: string;
  slug: string;
  title: string;
  content: string;
  hidden: boolean;
  required: boolean;
  updatedAt: string;
}

const KEY = ['admin', 'pages'] as const;
const PATH = `${API.market}/admin/pages`;
const CONTENT_MAX = 20_000;

/** Quản trị › Trang nội dung (ADM-05, bộ quyền SYSTEM): thêm, sửa, ẩn, xóa trang /trang/<đường dẫn> */
export function ContentPagesPage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api<AdminPage[]>(PATH) });
  const [editing, setEditing] = useState<AdminPage | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminPage | null>(null);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: KEY }),
      qc.invalidateQueries({ queryKey: ['content-page'] }),
      qc.invalidateQueries({ queryKey: ['content-pages'] }),
    ]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        crumbs={[{ label: 'Nội dung sàn' }, { label: 'Trang nội dung' }]}
        title="Trang nội dung"
        description="Giới thiệu, điều khoản, chính sách. Đặt link tới trang ở Thông tin sàn › Chân trang."
        actions={
          <Button className="h-10 rounded-lg px-5" onClick={() => setEditing('new')}>
            <IconPlus /> Thêm trang
          </Button>
        }
      />
      <div className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        {list.isPending ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : list.data.length === 0 ? (
          <EmptyState icon={IconFileText} title="Chưa có trang nào" />
        ) : (
          <ul className="divide-y">
            {list.data.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{p.title}</span>
                    {p.hidden && <StatusBadge tone="neutral">Đã ẩn</StatusBadge>}
                    {p.required && (
                      <span
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                        title="Form đăng ký hoặc mở shop dẫn tới trang này"
                      >
                        <IconLock className="size-3.5" /> Bắt buộc có
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    <span className="font-mono">/trang/{p.slug}</span> · sửa{' '}
                    {formatDateTime(p.updatedAt)}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {!p.hidden && (
                    <Button asChild size="icon-sm" variant="ghost" className="rounded-full">
                      <Link to={`/trang/${p.slug}`} target="_blank" aria-label={`Mở ${p.title}`}>
                        <IconExternalLink />
                      </Link>
                    </Button>
                  )}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="rounded-full"
                    aria-label={`Sửa ${p.title}`}
                    onClick={() => setEditing(p)}
                  >
                    <IconPencil />
                  </Button>
                  {!p.required && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="rounded-full text-destructive hover:text-destructive"
                      aria-label={`Xóa ${p.title}`}
                      onClick={() => setDeleting(p)}
                    >
                      <IconTrash />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <PageDialog editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <DeleteDialog page={deleting} onClose={() => setDeleting(null)} onDeleted={refresh} />
    </div>
  );
}

interface FormValues {
  title: string;
  slug: string;
  content: string;
  hidden: boolean;
}

function PageDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: AdminPage | 'new' | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const page = editing === 'new' ? null : editing;
  const [slugTouched, setSlugTouched] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    mode: 'onTouched',
    defaultValues: { title: '', slug: '', content: '', hidden: false },
  });

  useEffect(() => {
    if (!editing) return;
    reset({
      title: page?.title ?? '',
      slug: page?.slug ?? '',
      content: page?.content ?? '',
      hidden: page?.hidden ?? false,
    });
    setSlugTouched(!!page);
    // chỉ điền lại khi mở cửa sổ mới
  }, [editing]);

  async function onSubmit(f: FormValues) {
    const body = { ...f, title: f.title.trim(), slug: f.slug.trim(), content: f.content.trim() };
    try {
      if (page) await api(`${PATH}/${page.id}`, { method: 'PATCH', body });
      else await api(PATH, { method: 'POST', body });
      await onSaved();
      toast.success(page ? 'Đã lưu trang.' : 'Đã thêm trang.');
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SLUG_TAKEN') {
        setError('slug', { type: 'server', message: e.message }, { shouldFocus: true });
        return;
      }
      showApiError(e, setError);
    }
  }

  const title = register('title', { validate: (v) => !!v.trim() || 'Vui lòng nhập tiêu đề.' });

  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && !isSubmitting && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-3xl">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {page ? `Sửa "${page.title}"` : 'Thêm trang'}
            </DialogTitle>
            <DialogDescription>
              Con số chèn từ danh sách tự đổi theo Cấu hình chính sách, không phải sửa lại trang.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Tiêu đề" htmlFor="p-title" required error={errors.title?.message}>
              <Input
                id="p-title"
                maxLength={120}
                aria-invalid={!!errors.title}
                className={inputClass}
                {...title}
                onChange={(e) => {
                  void title.onChange(e);
                  if (!slugTouched) setValue('slug', slugify(e.target.value));
                }}
              />
            </FormField>
            <FormField
              label="Đường dẫn"
              htmlFor="p-slug"
              required
              error={errors.slug?.message}
              hint={page?.required ? 'Trang bắt buộc nên không đổi đường dẫn.' : undefined}
            >
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-sm text-muted-foreground">
                  /trang/
                </span>
                <Input
                  id="p-slug"
                  maxLength={80}
                  disabled={page?.required}
                  aria-invalid={!!errors.slug}
                  className={cn(inputClass, 'pl-[4.4rem] font-mono text-sm')}
                  {...register('slug', {
                    onChange: () => setSlugTouched(true),
                    validate: (v) =>
                      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v.trim()) ||
                      'Chỉ gồm chữ thường không dấu, số và dấu gạch nối.',
                  })}
                />
              </div>
            </FormField>
          </div>

          <FormField label="Nội dung" htmlFor="p-content" required error={errors.content?.message}>
            <Controller
              control={control}
              name="content"
              rules={{ validate: (v) => !!v.trim() || 'Vui lòng nhập nội dung.' }}
              render={({ field }) => (
                <RichTextEditor
                  id="p-content"
                  value={field.value}
                  onChange={field.onChange}
                  maxLength={CONTENT_MAX}
                  invalid={!!errors.content}
                />
              )}
            />
          </FormField>

          {!page?.required && (
            <Controller
              control={control}
              name="hidden"
              render={({ field }) => (
                <label className="flex w-fit cursor-pointer items-center gap-2.5">
                  <Switch checked={!field.value} onCheckedChange={(v) => field.onChange(!v)} />
                  <span className="text-sm text-ink">
                    {field.value ? 'Đang ẩn' : 'Hiện trên sàn'}
                  </span>
                </label>
              )}
            />
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" className="min-w-28" disabled={isSubmitting}>
              {isSubmitting && <IconLoader2 className="animate-spin" />}
              {page ? 'Lưu' : 'Thêm trang'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  page,
  onClose,
  onDeleted,
}: {
  page: AdminPage | null;
  onClose: () => void;
  onDeleted: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!page) return;
    setBusy(true);
    try {
      await api(`${PATH}/${page.id}`, { method: 'DELETE' });
      await onDeleted();
      toast.success('Đã xóa trang.');
      onClose();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6 text-charcoal">
            Xóa trang &quot;{page?.title}&quot;?
          </DialogTitle>
          <DialogDescription>
            Link tới trang này ở chân trang sẽ không mở được nữa. Muốn dùng lại sau này thì hãy ẩn.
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
