import {
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTag,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { FormField, inputClass } from '@/components/console/form-field';
import { ImageUpload } from '@/components/console/image-upload';
import { Pager } from '@/components/console/pager';
import { PageHeader } from '@/components/layout/page-header';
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
import { Textarea } from '@/components/ui/textarea';
import { useDebounced } from '@/hooks/use-debounced';
import { API, api, ApiError } from '@/lib/api';
import type { AdminBrand, BrandStatus } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import { LIMITS } from '@/lib/limits';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';

const PATH = `${API.market}/admin/brands`;
const BRANDS_KEY = ['admin', 'brands'] as const;
const PAGE_SIZE = 20;

const TABS: Array<[BrandStatus, string]> = [
  ['ACTIVE', 'Đang dùng'],
  ['PENDING', 'Chờ duyệt'],
  ['HIDDEN', 'Ngừng dùng'],
];
const EMPTY: Record<BrandStatus, string> = {
  ACTIVE: 'Chưa có thương hiệu nào',
  PENDING: 'Không có đề xuất nào đang chờ',
  HIDDEN: 'Không có thương hiệu ngừng dùng',
};

type Editing = { brand: AdminBrand | null } | null;

/** Quản trị › Thương hiệu (CAT-05, bộ quyền MODERATION): thêm, sửa, ngừng dùng, duyệt đề xuất của shop */
export function BrandsPage() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = (TABS.find(([s]) => s === params.get('status'))?.[0] ?? 'ACTIVE') as BrandStatus;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);
  const debounced = useDebounced(search.trim());
  const [editing, setEditing] = useState<Editing>(null);
  const [rejecting, setRejecting] = useState<AdminBrand | null>(null);
  const [deleting, setDeleting] = useState<AdminBrand | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const update = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (!('page' in next)) p.delete('page');
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if (debounced !== q) update({ q: debounced || null });
  }, [debounced]);

  const fetchPage = (s: BrandStatus, p: number, pageSize: number) =>
    api<Page<AdminBrand>>(PATH, { query: { status: s, q: q || undefined, page: p, pageSize } });
  const list = useQuery({
    queryKey: [...BRANDS_KEY, status, q, page],
    queryFn: () => fetchPage(status, page, PAGE_SIZE),
    placeholderData: keepPreviousData,
  });
  const pending = useQuery({
    queryKey: [...BRANDS_KEY, 'pending-count'],
    queryFn: () => api<Page<AdminBrand>>(PATH, { query: { status: 'PENDING', pageSize: 1 } }),
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: BRANDS_KEY }),
      queryClient.invalidateQueries({ queryKey: ['products'] }),
    ]);

  async function act(brand: AdminBrand, run: () => Promise<unknown>, done: string) {
    setBusyId(brand.id);
    try {
      await run();
      toast.success(done);
    } catch (e) {
      showApiError(e);
    } finally {
      await refresh();
      setBusyId(null);
    }
  }
  const approve = (b: AdminBrand) =>
    act(
      b,
      () => api(`${PATH}/${b.id}/decision`, { method: 'POST', body: { decision: 'APPROVE' } }),
      `Đã duyệt thương hiệu ${b.name}.`,
    );
  const toggle = (b: AdminBrand) =>
    act(
      b,
      () =>
        api(`${PATH}/${b.id}`, {
          method: 'PATCH',
          body: { status: b.status === 'ACTIVE' ? 'HIDDEN' : 'ACTIVE' },
        }),
      b.status === 'ACTIVE' ? `Đã ngừng dùng ${b.name}.` : `Đã dùng lại ${b.name}.`,
    );

  const rows = list.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Kiểm duyệt' }, { label: 'Thương hiệu' }]}
        title="Thương hiệu"
        description="Người bán chọn thương hiệu khi đăng hàng, người mua lọc và tìm theo thương hiệu."
        actions={
          <Button className="h-10 rounded-lg px-5" onClick={() => setEditing({ brand: null })}>
            <IconPlus /> Thêm thương hiệu
          </Button>
        }
      />

      <div className="rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        <div className="flex flex-col gap-2 border-b px-4 pt-2 md:flex-row md:items-end md:justify-between md:px-5">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => update({ status: value === 'ACTIVE' ? null : value })}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm whitespace-nowrap transition',
                  status === value
                    ? 'border-navy font-semibold text-navy'
                    : 'border-transparent text-ink/60 hover:text-navy',
                )}
              >
                {label}
                {value === 'PENDING' && (pending.data?.total ?? 0) > 0 && (
                  <span className="rounded-full bg-navy px-1.5 text-xs font-semibold text-white">
                    {pending.data!.total}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="relative mb-2.5 md:w-64">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Tìm thương hiệu"
              placeholder="Tìm thương hiệu…"
              maxLength={40}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={cn(inputClass, 'pl-9')}
            />
          </div>
        </div>

        {list.isPending ? (
          <div className="divide-y">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Skeleton className="size-10 rounded-lg" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={IconTag} title={q ? 'Không tìm thấy thương hiệu' : EMPTY[status]} />
        ) : (
          <ul className="divide-y">
            {rows.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center md:px-5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
                    {b.logoUrl ? (
                      <img src={b.logoUrl} alt="" className="size-full object-contain p-1" />
                    ) : (
                      <span className="text-sm font-semibold text-ink/40">
                        {b.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{b.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {b.productCount.toLocaleString('vi-VN')} sản phẩm
                      {status !== 'PENDING' && ` · thứ tự ${b.sort}`}
                      {b.proposedBy && (
                        <>
                          {' · '}
                          <Link
                            to={`/quan-tri/shop/${b.proposedBy.shopId}`}
                            className="hover:text-navy hover:underline"
                          >
                            {b.proposedBy.shopName} đề xuất
                          </Link>
                        </>
                      )}
                    </div>
                    {b.keywords.length > 1 && (
                      <div className="truncate text-xs text-muted-foreground">
                        Từ khóa: {b.keywords.join(', ')}
                      </div>
                    )}
                    {b.rejectReason && (
                      <div className="text-xs text-destructive">
                        Lý do từ chối: {b.rejectReason}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {busyId === b.id && <IconLoader2 className="size-4 animate-spin text-navy" />}
                  {b.status === 'PENDING' ? (
                    <>
                      <Button
                        size="sm"
                        className="rounded-lg"
                        disabled={!!busyId}
                        onClick={() => void approve(b)}
                      >
                        <IconCheck /> Duyệt
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-lg"
                        disabled={!!busyId}
                        onClick={() => setRejecting(b)}
                      >
                        <IconX /> Từ chối
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      disabled={!!busyId}
                      onClick={() => void toggle(b)}
                    >
                      {b.status === 'ACTIVE' ? <IconEyeOff /> : <IconEye />}
                      {b.status === 'ACTIVE' ? 'Ngừng dùng' : 'Dùng lại'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-lg"
                    disabled={!!busyId}
                    onClick={() => setEditing({ brand: b })}
                  >
                    <IconPencil /> Sửa
                  </Button>
                  {b.productCount === 0 && b.status !== 'PENDING' && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Xóa ${b.name}`}
                      disabled={!!busyId}
                      onClick={() => setDeleting(b)}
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
      {list.data && (
        <Pager
          className="mt-5"
          page={list.data.page}
          pageSize={list.data.pageSize}
          total={list.data.total}
          onChange={(p) => update({ page: p > 1 ? String(p) : null })}
        />
      )}

      <BrandDialog editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <RejectDialog brand={rejecting} onClose={() => setRejecting(null)} onDone={refresh} />
      <DeleteDialog brand={deleting} onClose={() => setDeleting(null)} onDone={refresh} />
    </div>
  );
}

function BrandDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        {editing && (
          <BrandForm
            key={editing.brand?.id ?? 'new'}
            brand={editing.brand}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BrandForm({
  brand,
  onClose,
  onSaved,
}: {
  brand: AdminBrand | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [name, setName] = useState(brand?.name ?? '');
  const [keywords, setKeywords] = useState((brand?.keywords ?? []).join(', '));
  const [logoUrl, setLogoUrl] = useState(brand?.logoUrl ?? '');
  const [sort, setSort] = useState(String(brand?.sort ?? 100));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const bad: Record<string, string> = {};
    if (name.trim().length < 2) bad.name = 'Tên thương hiệu từ 2 đến 40 ký tự.';
    if (!/^\d{1,4}$/.test(sort.trim())) bad.sort = 'Thứ tự là số nguyên từ 0 đến 9999.';
    setErrors(bad);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      await api(brand ? `${PATH}/${brand.id}` : PATH, {
        method: brand ? 'PATCH' : 'POST',
        body: {
          name: name.trim(),
          keywords: keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          logoUrl: logoUrl || null,
          sort: Number(sort),
        },
      });
      await onSaved();
      toast.success(brand ? 'Đã lưu thương hiệu.' : `Đã thêm thương hiệu ${name.trim()}.`);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'BRAND_EXISTS') {
        setErrors({ name: 'Thương hiệu này đã có.' });
      } else if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else showApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="space-y-5">
      <DialogHeader className="text-left">
        <DialogTitle className="pr-6 text-charcoal">
          {brand ? `Sửa thương hiệu ${brand.name}` : 'Thêm thương hiệu'}
        </DialogTitle>
        <DialogDescription>
          Đổi tên thì link lọc cũ của thương hiệu không dùng được nữa.
        </DialogDescription>
      </DialogHeader>
      <FormField label="Tên" htmlFor="b-name" required error={errors.name}>
        <Input
          id="b-name"
          maxLength={40}
          value={name}
          className={inputClass}
          aria-invalid={!!errors.name}
          onChange={(e) => setName(e.target.value)}
        />
      </FormField>
      <FormField
        label="Từ khóa tìm kiếm"
        htmlFor="b-keywords"
        error={errors.keywords}
        hint="Các cụm từ khách gõ để chỉ hãng này, cách nhau dấu phẩy. Ví dụ Apple: iphone, ipad, macbook."
      >
        <Textarea
          id="b-keywords"
          rows={2}
          maxLength={600}
          value={keywords}
          className="rounded-lg bg-white focus-visible:border-champagne"
          aria-invalid={!!errors.keywords}
          onChange={(e) => setKeywords(e.target.value)}
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Logo" error={errors.logoUrl}>
          <ImageUpload
            value={logoUrl}
            onChange={setLogoUrl}
            endpoint="catalog-image"
            maxMb={LIMITS.shopLogoMaxMb}
            aspect="aspect-[2/1]"
            fit="contain"
            removable
            onBusy={setUploading}
          />
        </FormField>
        <FormField
          label="Thứ tự ưu tiên"
          htmlFor="b-sort"
          error={errors.sort}
          hint="Câu tìm có tên nhiều hãng thì hãng số nhỏ được chọn trước."
        >
          <Input
            id="b-sort"
            inputMode="numeric"
            maxLength={4}
            value={sort}
            className={cn(inputClass, 'tabular-nums')}
            aria-invalid={!!errors.sort}
            onChange={(e) => setSort(e.target.value)}
          />
        </FormField>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button type="submit" className="min-w-28" disabled={busy || uploading}>
          {busy && <IconLoader2 className="animate-spin" />} {brand ? 'Lưu' : 'Thêm'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function RejectDialog({
  brand,
  onClose,
  onDone,
}: {
  brand: AdminBrand | null;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason('');
    setError('');
  }, [brand]);

  async function submit() {
    if (!reason.trim()) return setError('Vui lòng nhập lý do từ chối.');
    setBusy(true);
    try {
      await api(`${PATH}/${brand!.id}/decision`, {
        method: 'POST',
        body: { decision: 'REJECT', reason: reason.trim() },
      });
      toast.success(`Đã từ chối thương hiệu ${brand!.name}.`);
      onClose();
    } catch (e) {
      showApiError(e);
    } finally {
      await onDone();
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!brand} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6 text-charcoal">
            Từ chối thương hiệu {brand?.name}
          </DialogTitle>
          <DialogDescription>
            {brand && brand.productCount > 0
              ? `${brand.productCount.toLocaleString('vi-VN')} sản phẩm đang gắn sẽ chuyển về không có thương hiệu. `
              : ''}
            Shop nhận được thông báo kèm lý do.
          </DialogDescription>
        </DialogHeader>
        <FormField label="Lý do" htmlFor="b-reason" required error={error}>
          <Textarea
            id="b-reason"
            rows={3}
            maxLength={500}
            value={reason}
            className="rounded-lg bg-white focus-visible:border-champagne"
            aria-invalid={!!error}
            onChange={(e) => {
              setReason(e.target.value);
              setError('');
            }}
          />
        </FormField>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
            {busy && <IconLoader2 className="animate-spin" />} Từ chối
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  brand,
  onClose,
  onDone,
}: {
  brand: AdminBrand | null;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await api(`${PATH}/${brand!.id}`, { method: 'DELETE' });
      toast.success(`Đã xóa thương hiệu ${brand!.name}.`);
      onClose();
    } catch (e) {
      showApiError(e);
    } finally {
      await onDone();
      setBusy(false);
    }
  }
  return (
    <Dialog open={!!brand} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6 text-charcoal">Xóa thương hiệu {brand?.name}?</DialogTitle>
          <DialogDescription>Chưa có sản phẩm nào gắn thương hiệu này.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
            {busy && <IconLoader2 className="animate-spin" />} Xóa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
