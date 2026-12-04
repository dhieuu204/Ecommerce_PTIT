import { IconActivity, IconBolt, IconCalendarTime, IconPhotoOff } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { inputClass, SectionCard } from '@/components/console/form-field';
import { PANEL } from '@/components/console/list-tools';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog, ReasonDialog } from '@/components/orders/order-parts';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useReasonLabels } from '@/hooks/use-reasons';
import type { AdminFlashProduct, FlashHours } from '@/lib/admin-content-types';
import { API, api, ApiError } from '@/lib/api';
import { hasAnyPermission, useCurrentUser } from '@/lib/auth';
import { flashDayLabel, flashRange } from '@/lib/flash-slots';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Slot {
  startAt: string;
  endAt: string;
  running: boolean;
  productCount: number;
}
interface Affected {
  slots: Array<{ startAt: string; products: number }>;
  products: number;
  shops: number;
}

const KEY = ['admin', 'flash-sales'] as const;
const PATH = `${API.market}/admin/flash-sales`;
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
const day = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * Quản trị › Flash Sale: khung giờ trong ngày (FLS-04, bộ quyền SYSTEM) và gỡ sản phẩm khỏi khung đang chạy hoặc
 * sắp tới (FLS-05, bộ quyền MODERATION).
 */
export function AdminFlashSalesPage() {
  const me = useCurrentUser();
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        crumbs={[{ label: 'Nội dung sàn' }, { label: 'Flash Sale' }]}
        title="Flash Sale"
        actions={
          <Button asChild variant="outline" className="rounded-lg">
            <Link to="/quan-tri/flash-sale/theo-doi">
              <IconActivity /> Phòng theo dõi
            </Link>
          </Button>
        }
      />
      <HoursCard canEdit={hasAnyPermission(me?.permissions, ['SYSTEM'])} />
      <SlotItems canModerate={hasAnyPermission(me?.permissions, ['MODERATION'])} meId={me?.id} />
    </div>
  );
}

function HourChips({ hours }: { hours: number[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {hours.map((h) => (
        <span
          key={h}
          className="rounded-md bg-champagne-50 px-2 py-0.5 text-sm font-medium text-navy tabular-nums"
        >
          {hour(h)}
        </span>
      ))}
    </span>
  );
}

function HoursCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...KEY, 'hours'],
    queryFn: () => api<FlashHours>(`${PATH}/hours`),
  });
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState(false);
  /** Khung bị bỏ đang có hàng của shop: chờ admin xác nhận */
  const [conflict, setConflict] = useState<{ info: Affected; cancel: boolean } | null>(null);
  const data = q.data;
  useEffect(() => {
    if (!editing || !data) return;
    setPicked(data.next?.hours ?? data.hours);
    setFrom(data.next?.from ?? data.earliest);
  }, [editing]);

  const save = async (opts: { cancel: boolean; force: boolean }) => {
    setBusy(true);
    try {
      const next = opts.cancel
        ? await api<FlashHours>(`${PATH}/hours/next`, {
            method: 'DELETE',
            query: { force: opts.force ? 'true' : undefined },
          })
        : await api<FlashHours>(`${PATH}/hours`, {
            method: 'PUT',
            body: { hours: picked, from, force: opts.force },
          });
      qc.setQueryData([...KEY, 'hours'], next);
      void qc.invalidateQueries({ queryKey: [...KEY, 'slots'] });
      setEditing(false);
      setConflict(null);
      toast.success(
        opts.cancel
          ? 'Đã bỏ lần đổi khung giờ.'
          : `Khung giờ mới áp dụng từ ${day(from)}.${opts.force ? ' Đã báo các shop có hàng bị gỡ.' : ''}`,
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 'FLASH_SLOTS_IN_USE') {
        setConflict({ info: e.details as unknown as Affected, cancel: opts.cancel });
      } else {
        toast.error(
          e instanceof ApiError
            ? (Object.values(e.fields)[0] ?? e.message)
            : 'Chưa lưu được, bạn thử lại.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      title="Khung giờ"
      actions={
        canEdit && data && !editing ? (
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg"
            onClick={() => setEditing(true)}
          >
            Đổi khung giờ
          </Button>
        ) : undefined
      }
    >
      {q.isPending ? (
        <Skeleton className="h-16 rounded-xl" />
      ) : q.isError ? (
        <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
      ) : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="w-40 shrink-0 text-muted-foreground">Đang dùng</span>
            <HourChips hours={data!.hours} />
          </div>
          {data!.next && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="w-40 shrink-0 text-muted-foreground">Từ {day(data!.next.from)}</span>
              <HourChips hours={data!.next.hours} />
              {canEdit && !editing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save({ cancel: true, force: false })}
                  className="text-left text-sm text-ink/55 hover:text-red-600 sm:ml-auto"
                >
                  Bỏ lần đổi này
                </button>
              )}
            </div>
          )}
          {editing && (
            <div className="space-y-4 border-t pt-4">
              <div>
                <div className="mb-2 font-medium text-charcoal">Giờ bắt đầu các khung</div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8 lg:grid-cols-12">
                  {Array.from({ length: 24 }, (_, h) => {
                    const on = picked.includes(h);
                    return (
                      <button
                        key={h}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setPicked((l) =>
                            on ? l.filter((x) => x !== h) : [...l, h].sort((a, b) => a - b),
                          )
                        }
                        className={cn(
                          'h-9 rounded-lg border text-sm tabular-nums transition',
                          on
                            ? 'border-navy bg-navy font-semibold text-white'
                            : 'border-ink/15 text-ink/70 hover:border-navy/40',
                        )}
                      >
                        {hour(h)}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Mỗi khung kéo dài tới giờ bắt đầu của khung sau, khung cuối kéo tới khung đầu ngày
                  hôm sau.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="block">
                  <span className="mb-1.5 block font-medium text-charcoal">Áp dụng từ ngày</span>
                  <Input
                    type="date"
                    value={from}
                    min={data!.earliest}
                    onChange={(e) => setFrom(e.target.value)}
                    className={cn(inputClass, 'w-44')}
                  />
                </label>
                <div className="flex gap-2 sm:ml-auto">
                  <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
                    Hủy
                  </Button>
                  <Button
                    disabled={busy || picked.length === 0 || !from}
                    onClick={() => void save({ cancel: false, force: false })}
                  >
                    Lưu khung giờ
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={!!conflict}
        onOpenChange={(o) => !o && setConflict(null)}
        title="Có hàng ở khung sắp bị bỏ"
        description={`${conflict?.info.shops ?? 0} shop đã đăng ký ${conflict?.info.products ?? 0} sản phẩm ở các khung này. Tiếp tục thì hàng được gỡ khỏi khung và từng shop nhận thông báo.`}
        confirmLabel="Đổi khung và gỡ hàng"
        onConfirm={() => save({ cancel: conflict!.cancel, force: true })}
      >
        <ul className="space-y-1 text-sm">
          {conflict?.info.slots.map((s) => (
            <li key={s.startAt} className="flex justify-between gap-4 rounded-lg bg-page px-3 py-2">
              <span>
                {flashDayLabel(s.startAt)}, {flashRange({ startAt: s.startAt })}
              </span>
              <span className="text-muted-foreground">{s.products} sản phẩm</span>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </SectionCard>
  );
}

function SlotItems({ canModerate, meId }: { canModerate: boolean; meId?: string }) {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const reasons = useReasonLabels('FLASH_REMOVE');
  const slots = useQuery({
    queryKey: [...KEY, 'slots'],
    queryFn: () => api<Slot[]>(`${API.market}/flash-sales/slots`),
  });
  const list = slots.data ?? [];
  const slot = list.find((s) => s.startAt === params.get('khung')) ?? list[0];
  const items = useQuery({
    queryKey: [...KEY, 'items', slot?.startAt],
    queryFn: () => api<AdminFlashProduct[]>(PATH, { query: { startAt: slot!.startAt } }),
    enabled: !!slot,
  });
  const [target, setTarget] = useState<{
    p: AdminFlashProduct;
    action: 'remove' | 'restore';
  } | null>(null);

  const submit = async (reason: string) => {
    try {
      const next = await api<AdminFlashProduct[]>(`${PATH}/${target!.action}`, {
        method: 'POST',
        body: { startAt: slot!.startAt, productId: target!.p.productId, reason },
      });
      qc.setQueryData([...KEY, 'items', slot!.startAt], next);
      void qc.invalidateQueries({ queryKey: [...KEY, 'slots'] });
      toast.success(
        target!.action === 'remove' ? 'Đã gỡ sản phẩm khỏi khung.' : 'Đã trả sản phẩm về khung.',
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Chưa thực hiện được, bạn thử lại.');
      throw e;
    }
  };

  return (
    <section className={PANEL}>
      <div className="flex gap-2 overflow-x-auto border-b px-4 py-3 [scrollbar-width:none] sm:flex-wrap md:px-5 [&::-webkit-scrollbar]:hidden">
        {slots.isPending &&
          Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-32 shrink-0 rounded-lg" />
          ))}
        {list.map((s) => {
          const on = s.startAt === slot?.startAt;
          return (
            <button
              key={s.startAt}
              type="button"
              aria-pressed={on}
              onClick={() => setParams({ khung: s.startAt }, { replace: true })}
              className={cn(
                'shrink-0 rounded-lg border px-3 py-1.5 text-left transition',
                on ? 'border-navy bg-champagne-50' : 'border-ink/15 hover:border-navy/40',
              )}
            >
              <span
                className={cn(
                  'block text-sm font-semibold tabular-nums',
                  on ? 'text-navy' : 'text-charcoal',
                )}
              >
                {flashRange(s)}
              </span>
              <span className="block text-[11px] text-ink/55">
                {s.running ? 'Đang diễn ra' : flashDayLabel(s.startAt)} · {s.productCount} sản phẩm
              </span>
            </button>
          );
        })}
      </div>
      {slots.isError ? (
        <LoadError message={slots.error.message} onRetry={() => void slots.refetch()} />
      ) : items.isError ? (
        <LoadError message={items.error.message} onRetry={() => void items.refetch()} />
      ) : !items.data ? (
        <div className="space-y-3 p-4 md:p-5">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ) : items.data.length === 0 ? (
        <EmptyState icon={IconBolt} title="Chưa có shop nào đăng ký khung này" />
      ) : (
        <ul className="divide-y">
          {items.data.map((p) => {
            const removed = p.removedReason !== null;
            return (
              <li key={p.productId} className="flex flex-col gap-3 px-4 py-4 md:px-5 lg:flex-row">
                <div className="flex min-w-0 flex-1 gap-3">
                  <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
                    {p.image ? (
                      <img src={p.image} alt="" className="size-full object-contain" />
                    ) : (
                      <IconPhotoOff className="size-5 text-ink/25" />
                    )}
                  </span>
                  <div className="min-w-0 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-charcoal">{p.name}</span>
                      {removed && <StatusBadge tone="danger">Đã gỡ</StatusBadge>}
                      {p.status !== 'ACTIVE' && (
                        <StatusBadge tone="neutral">Không đang bán</StatusBadge>
                      )}
                    </div>
                    <Link
                      to={`/quan-tri/shop/${p.shop.id}`}
                      className="text-xs text-muted-foreground hover:text-navy"
                    >
                      {p.shop.name}
                    </Link>
                    {removed && (
                      <p className="mt-1 text-xs text-red-700">Lý do: {p.removedReason}</p>
                    )}
                  </div>
                </div>
                <div className="min-w-0 lg:w-96">
                  <ul className="space-y-1 text-sm">
                    {p.variants.map((v) => (
                      <li key={v.variantId} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate text-ink/70">
                          {v.variantName || 'Mặc định'}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <span className="text-xs text-ink/45 line-through">
                            {formatMoney(v.price)}
                          </span>{' '}
                          <b className="font-semibold text-navy">{formatMoney(v.flashPrice)}</b>{' '}
                          <span className="text-xs text-muted-foreground">
                            {v.sold}/{v.quantity} suất
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                {canModerate && (
                  <div className="shrink-0 lg:w-24 lg:text-right">
                    {p.shop.ownerId === meId ? (
                      <span className="text-xs text-muted-foreground">Shop của bạn</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className={cn(
                          'rounded-lg',
                          !removed && 'text-red-700 hover:bg-red-50 hover:text-red-700',
                        )}
                        onClick={() => setTarget({ p, action: removed ? 'restore' : 'remove' })}
                      >
                        {removed ? 'Trả lại' : 'Gỡ'}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ReasonDialog
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target?.action === 'restore' ? 'Trả sản phẩm về khung?' : 'Gỡ khỏi Flash Sale?'}
        description={
          <>
            <span className="line-clamp-2 font-medium text-charcoal">{target?.p.name}</span>
            <span className="mt-1 flex items-center gap-1">
              <IconCalendarTime className="size-4" /> {slot && flashRange(slot)}
            </span>
            <span className="mt-1 block">
              {target?.action === 'restore'
                ? 'Sản phẩm bán lại giá Flash trong khung này. Shop nhận thông báo.'
                : 'Sản phẩm về giá thường ngay, đơn đã đặt giữ nguyên giá. Shop nhận lý do và không đăng ký lại được ở khung này.'}
            </span>
          </>
        }
        reasons={target?.action === 'restore' ? ['Gỡ nhầm sản phẩm'] : reasons}
        minLength={5}
        destructive={target?.action !== 'restore'}
        confirmLabel={target?.action === 'restore' ? 'Trả lại' : 'Gỡ'}
        onSubmit={submit}
      />
    </section>
  );
}
