import {
  IconArrowDown,
  IconArrowUp,
  IconEye,
  IconEyeOff,
  IconFolders,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { SellerProductPicker } from '@/components/console/entity-picker';
import { FormField, inputClass } from '@/components/console/form-field';
import { SectionBuilder } from '@/components/console/section-builder';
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
import { useMyShop } from '@/hooks/use-my-shop';
import { API, api, ApiError } from '@/lib/api';
import type { SellerGroup } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import { cn } from '@/lib/utils';

const GROUPS_PATH = `${API.market}/shops/me/groups`;
export const SELLER_GROUPS_KEY = ['seller', 'groups'] as const;

const TABS = [
  ['bo-cuc', 'Bố cục'],
  ['nhom-hang', 'Nhóm hàng'],
] as const;

/** Kênh người bán › Trang shop (SHP-08): dựng trang bằng khối và nhóm hàng riêng */
export function ShopPageBuilder() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'nhom-hang' ? 'nhom-hang' : 'bo-cuc';
  const shop = useMyShop();
  const shopId = shop.data?.shop?.id ?? '';
  return (
    <div className="mx-auto max-w-4xl">
      <nav className="mb-5 flex gap-1 border-b" aria-label="Trang shop">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value ? 'page' : undefined}
            onClick={() => setParams(value === 'bo-cuc' ? {} : { tab: value }, { replace: true })}
            className={cn(
              '-mb-px border-b-2 px-3 py-2.5 text-sm transition',
              tab === value
                ? 'border-navy font-semibold text-navy'
                : 'border-transparent text-ink/60 hover:text-navy',
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'bo-cuc' ? (
        <SectionBuilder
          scope="shop"
          crumbs={[{ label: 'Shop' }, { label: 'Trang shop' }]}
          title="Trang shop"
          texts={{
            customized: 'Các khối hiện ở trang shop theo thứ tự dưới đây.',
            original: 'Đang dùng bố cục mặc định, tự theo hàng ghim và nhóm hàng của bạn.',
          }}
          viewTo={`/shop/${shopId}`}
          publicKey={['shop-sections']}
        />
      ) : (
        <GroupsManager />
      )}
    </div>
  );
}

function GroupsManager() {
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
      qc.invalidateQueries({ queryKey: ['public-shop'] }),
      qc.invalidateQueries({ queryKey: ['shop-sections'] }),
      qc.invalidateQueries({ queryKey: ['products'] }),
    ]);
  async function run(work: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await work();
      if (done) toast.success(done);
    } catch (e) {
      showApiError(e);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const move = (i: number, by: -1 | 1) => {
    const ids = groups.map((g) => g.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    void run(() => api(`${GROUPS_PATH}/order`, { method: 'PUT', body: { ids } }));
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Shop' }, { label: 'Trang shop' }, { label: 'Nhóm hàng' }]}
        title="Nhóm hàng"
        description="Nhóm riêng của shop, một sản phẩm nằm được trong nhiều nhóm."
        actions={
          <Button className="h-10 rounded-lg px-5" onClick={() => setEditing({ group: null })}>
            <IconPlus /> Thêm nhóm
          </Button>
        }
      />
      <div className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
        {list.isPending ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : groups.length === 0 ? (
          <EmptyState icon={IconFolders} title="Chưa có nhóm hàng nào" />
        ) : (
          <ol className="divide-y">
            {groups.map((g, i) => {
              const selling = g.products.filter((p) => p.status === 'ACTIVE').length;
              return (
                <li
                  key={g.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-5"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{g.name}</span>
                      {g.hidden && <StatusBadge tone="neutral">Đã ẩn</StatusBadge>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {g.products.length} sản phẩm
                      {selling < g.products.length && `, ${selling} đang bán`}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <IconAction
                      label={`Đưa ${g.name} lên`}
                      icon={IconArrowUp}
                      disabled={busy || i === 0}
                      onClick={() => move(i, -1)}
                    />
                    <IconAction
                      label={`Đưa ${g.name} xuống`}
                      icon={IconArrowDown}
                      disabled={busy || i === groups.length - 1}
                      onClick={() => move(i, 1)}
                    />
                    <IconAction
                      label={g.hidden ? `Hiện ${g.name}` : `Ẩn ${g.name}`}
                      icon={g.hidden ? IconEye : IconEyeOff}
                      disabled={busy}
                      onClick={() =>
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
                    <IconAction
                      label={`Sửa ${g.name}`}
                      icon={IconPencil}
                      disabled={busy}
                      onClick={() => setEditing({ group: g })}
                    />
                    <IconAction
                      label={`Xóa ${g.name}`}
                      icon={IconTrash}
                      disabled={busy}
                      onClick={() => setDeleting(g)}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <GroupDialog editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <Dialog open={!!deleting} onOpenChange={(o) => !o && !busy && setDeleting(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">Xóa nhóm {deleting?.name}?</DialogTitle>
            <DialogDescription>Sản phẩm trong nhóm vẫn bán bình thường.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setDeleting(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                await run(
                  () => api(`${GROUPS_PATH}/${deleting!.id}`, { method: 'DELETE' }),
                  'Đã xóa nhóm.',
                );
                setDeleting(null);
              }}
            >
              {busy && <IconLoader2 className="animate-spin" />} Xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function IconAction({
  label,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: React.ComponentType;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="rounded-full"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon />
    </Button>
  );
}

function GroupDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: { group: SellerGroup | null } | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-xl">
        {editing && (
          <GroupForm
            key={editing.group?.id ?? 'new'}
            group={editing.group}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GroupForm({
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErrors({ name: 'Vui lòng nhập tên nhóm.' });
    setBusy(true);
    try {
      await api(group ? `${GROUPS_PATH}/${group.id}` : GROUPS_PATH, {
        method: group ? 'PATCH' : 'POST',
        body: { name: name.trim(), productIds: ids },
      });
      await onSaved();
      toast.success(group ? 'Đã lưu nhóm hàng.' : 'Đã thêm nhóm hàng.');
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'GROUP_EXISTS') setErrors({ name: err.message });
      else if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else showApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="space-y-5">
      <DialogHeader className="text-left">
        <DialogTitle className="pr-6 text-charcoal">
          {group ? `Sửa nhóm ${group.name}` : 'Thêm nhóm hàng'}
        </DialogTitle>
        <DialogDescription>Sản phẩm hiện theo thứ tự dưới đây, tối đa 200.</DialogDescription>
      </DialogHeader>
      <FormField label="Tên nhóm" htmlFor="g-name" required error={errors.name}>
        <Input
          id="g-name"
          maxLength={60}
          value={name}
          className={inputClass}
          aria-invalid={!!errors.name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors({});
          }}
        />
      </FormField>
      <FormField label="Sản phẩm" error={errors.productIds}>
        <SellerProductPicker ids={ids} max={200} onChange={setIds} known={group?.products} />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button type="submit" className="min-w-28" disabled={busy}>
          {busy && <IconLoader2 className="animate-spin" />} {group ? 'Lưu' : 'Thêm nhóm'}
        </Button>
      </DialogFooter>
    </form>
  );
}
