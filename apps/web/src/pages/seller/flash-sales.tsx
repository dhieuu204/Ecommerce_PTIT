import {
  IconBolt,
  IconLoader2,
  IconLock,
  IconPencil,
  IconPhotoOff,
  IconPlus,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useDebounced } from '@/hooks/use-debounced';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { inputClass } from '@/components/form-bits';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/orders/order-parts';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { API, ApiError, api } from '@/lib/api';
import type { SellerProduct, SellerProductRow } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CARD } from '@/pages/checkout/checkout-parts';

/** Một khung ở Kênh người bán (GET /shops/me/flash-sales/slots) */
interface SellerSlot {
  startAt: string;
  endAt: string;
  running: boolean;
  productCount: number;
  myProductCount: number;
  /** Đã bắt đầu: không sửa được */
  locked: boolean;
}
interface Overview {
  rules: { minDiscountPercent: number; perUserLimit: number };
  slots: SellerSlot[];
}
/** Sản phẩm shop đã đăng ký trong một khung */
interface FlashProduct {
  productId: string;
  name: string;
  image: string | null;
  status: string;
  variants: Array<{
    variantId: string;
    variantName: string;
    price: number;
    available: number;
    flashPrice: number;
    quantity: number;
    sold: number;
  }>;
}

const KEY = ['seller', 'flash-sales'] as const;
const VN = 'Asia/Ho_Chi_Minh';
const hhmm = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const weekday = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN,
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
});
const dayOf = (t: number) => Math.floor((t + 7 * 3_600_000) / 86_400_000);

/** "Hôm nay", "Ngày mai" hoặc "Thứ bảy, 28/11" */
function dayLabel(iso: string) {
  const d = dayOf(Date.parse(iso)) - dayOf(Date.now());
  if (d === 0) return 'Hôm nay';
  if (d === 1) return 'Ngày mai';
  const s = weekday.format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const range = (s: { startAt: string; endAt: string }) =>
  `${hhmm.format(new Date(s.startAt))} – ${hhmm.format(new Date(s.endAt))}`;
const variantLabel = (v: { option1Value: string | null; option2Value: string | null }) =>
  [v.option1Value, v.option2Value].filter(Boolean).join(', ') || 'Mặc định';
const percentOff = (flash: number, price: number) => Math.round((1 - flash / price) * 100);

/**
 * Kênh người bán › Marketing › Flash Sale (FLS-01, docs/phan-tich/16): chọn khung giờ của sàn, thêm sản phẩm với
 * giá Flash và số suất từng phân loại. Hệ thống tự kiểm luật; khung đã bắt đầu thì khóa.
 */
export function SellerFlashSalesPage() {
  const [params, setParams] = useSearchParams();
  const overview = useQuery({
    queryKey: [...KEY, 'slots'],
    queryFn: () => api<Overview>(`${API.market}/shops/me/flash-sales/slots`),
  });
  const slots = overview.data?.slots ?? [];
  const picked = params.get('khung');
  const slot = slots.find((s) => s.startAt === picked) ?? slots.find((s) => !s.locked) ?? slots[0];
  const rules = overview.data?.rules;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Marketing' }, { label: 'Flash Sale' }]}
        title="Flash Sale"
        description={
          rules
            ? `Đăng ký sản phẩm vào các khung giờ Flash Sale của sàn. Giá Flash thấp hơn giá bán ít nhất ${rules.minDiscountPercent}%, mỗi khách mua tối đa ${rules.perUserLimit} sản phẩm mỗi phân loại. Chỉ sửa được trước giờ bắt đầu khung.`
            : undefined
        }
      />
      {overview.isPending ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : overview.isError ? (
        <div className={CARD}>
          <LoadError message={overview.error.message} onRetry={() => void overview.refetch()} />
        </div>
      ) : (
        <>
          <SlotPicker
            slots={slots}
            active={slot?.startAt}
            onPick={(s) => setParams({ khung: s }, { replace: true })}
          />
          {slot && rules && <SlotPanel slot={slot} rules={rules} />}
        </>
      )}
    </div>
  );
}

/** Các khung giờ, chia theo ngày; mỗi ô ghi số sản phẩm shop đã đăng ký */
function SlotPicker({
  slots,
  active,
  onPick,
}: {
  slots: SellerSlot[];
  active?: string;
  onPick: (startAt: string) => void;
}) {
  const days = new Map<string, SellerSlot[]>();
  for (const s of slots) {
    const label = s.running ? 'Đang diễn ra' : dayLabel(s.startAt);
    days.set(label, [...(days.get(label) ?? []), s]);
  }
  return (
    <div className={cn(CARD, 'space-y-3 p-4 md:p-5')}>
      {[...days.entries()].map(([label, list]) => (
        <div key={label} className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="w-28 shrink-0 pt-2 text-xs font-semibold text-ink/55">{label}</div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
            {list.map((s) => {
              const on = s.startAt === active;
              return (
                <button
                  key={s.startAt}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(s.startAt)}
                  className={cn(
                    'shrink-0 rounded-lg border px-3 py-1.5 text-left transition focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none',
                    on
                      ? 'border-navy bg-champagne-50'
                      : 'border-ink/15 bg-card hover:border-navy/40',
                  )}
                >
                  <span
                    className={cn(
                      'flex items-center gap-1 text-sm font-semibold tabular-nums',
                      on ? 'text-navy' : 'text-charcoal',
                    )}
                  >
                    {s.locked && <IconLock className="size-3.5" />}
                    {range(s)}
                  </span>
                  <span className="block text-[11px] text-ink/55">
                    {s.myProductCount ? `${s.myProductCount} sản phẩm của bạn` : 'Chưa có sản phẩm'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Sản phẩm của shop trong khung đang chọn */
function SlotPanel({ slot, rules }: { slot: SellerSlot; rules: Overview['rules'] }) {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: [...KEY, 'items', slot.startAt],
    queryFn: () =>
      api<FlashProduct[]>(`${API.market}/shops/me/flash-sales`, {
        query: { startAt: slot.startAt },
      }),
  });
  const [editing, setEditing] = useState<FlashProduct | 'new' | null>(null);
  const [removing, setRemoving] = useState<FlashProduct | null>(null);
  const refresh = (data: FlashProduct[]) => {
    qc.setQueryData([...KEY, 'items', slot.startAt], data);
    void qc.invalidateQueries({ queryKey: [...KEY, 'slots'] });
  };

  return (
    <section className={cn(CARD, 'mt-4')}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.06] px-4 py-3.5 md:px-5">
        <div>
          <h2 className="text-base font-bold text-charcoal">
            Khung {range(slot)} · {slot.running ? 'Đang diễn ra' : dayLabel(slot.startAt)}
          </h2>
          <p className="text-xs text-ink/55">
            {slot.locked
              ? 'Khung đã bắt đầu nên không sửa, không bỏ sản phẩm được nữa.'
              : `Cả sàn có ${slot.productCount} sản phẩm trong khung này.`}
          </p>
        </div>
        {!slot.locked && (
          <Button className="rounded-lg" onClick={() => setEditing('new')}>
            <IconPlus /> Thêm sản phẩm
          </Button>
        )}
      </header>

      {list.isPending ? (
        <div className="space-y-3 p-4 md:p-5">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : list.isError ? (
        <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          icon={IconBolt}
          title="Chưa có sản phẩm trong khung này"
          text={
            slot.locked
              ? 'Khung đã bắt đầu, bạn đăng ký cho các khung sắp tới nhé.'
              : 'Thêm sản phẩm, đặt giá Flash và số suất để bán trong khung giờ này.'
          }
        />
      ) : (
        <ul className="divide-y divide-ink/[0.06]">
          {list.data.map((p) => (
            <li key={p.productId} className="px-4 py-4 md:px-5">
              <div className="flex items-start gap-3">
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-page">
                  {p.image ? (
                    <img src={p.image} alt="" className="size-full object-contain" />
                  ) : (
                    <IconPhotoOff className="size-5 text-ink/30" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm font-semibold text-charcoal">{p.name}</div>
                  {p.status !== 'ACTIVE' && (
                    <p className="mt-0.5 text-xs text-amber-700">
                      Sản phẩm đang ẩn hoặc bị gỡ nên không bán giá Flash.
                    </p>
                  )}
                </div>
                {!slot.locked && (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => setEditing(p)}
                    >
                      <IconPencil /> Sửa
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-lg text-ink/60"
                      aria-label="Bỏ khỏi khung"
                      onClick={() => setRemoving(p)}
                    >
                      <IconTrash />
                    </Button>
                  </div>
                )}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ink/50">
                      <th className="pb-1.5 font-medium">Phân loại</th>
                      <th className="pb-1.5 text-right font-medium">Giá bán</th>
                      <th className="pb-1.5 text-right font-medium">Giá Flash</th>
                      <th className="pb-1.5 text-right font-medium">Đã bán / suất</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {p.variants.map((v) => (
                      <tr key={v.variantId} className="border-t border-ink/[0.05]">
                        <td className="py-1.5 text-ink/75">{v.variantName || 'Mặc định'}</td>
                        <td className="py-1.5 text-right text-ink/55">{formatMoney(v.price)}</td>
                        <td className="py-1.5 text-right font-semibold text-navy">
                          {formatMoney(v.flashPrice)}
                          <span className="ml-1 text-xs font-normal text-ink/45">
                            -{percentOff(v.flashPrice, v.price)}%
                          </span>
                        </td>
                        <td className="py-1.5 text-right text-ink/75">
                          {v.sold} / {v.quantity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <EditDialog
          slot={slot}
          rules={rules}
          initial={editing === 'new' ? null : editing}
          exclude={(list.data ?? []).map((p) => p.productId)}
          onClose={() => setEditing(null)}
          onSaved={(data) => {
            refresh(data);
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Bỏ sản phẩm khỏi khung?"
        description={
          removing
            ? `"${removing.name}" sẽ không bán giá Flash trong khung ${range(slot)}.`
            : undefined
        }
        confirmLabel="Bỏ khỏi khung"
        onConfirm={async () => {
          try {
            const data = await api<FlashProduct[]>(
              `${API.market}/shops/me/flash-sales/${removing!.productId}`,
              { method: 'DELETE', query: { startAt: slot.startAt } },
            );
            refresh(data);
            toast.success('Đã bỏ sản phẩm khỏi khung.');
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Chưa bỏ được, bạn thử lại.');
            throw e;
          }
        }}
      />
    </section>
  );
}

interface Row {
  on: boolean;
  flashPrice: string;
  quantity: string;
}

/** Giá Flash gợi ý: giảm đúng mức tối thiểu, làm tròn xuống tới 1.000đ */
const suggest = (price: number, minOff: number) =>
  String(Math.floor((price * (100 - minOff)) / 100 / 1000) * 1000);

/**
 * Thêm hoặc sửa một sản phẩm trong khung: chọn sản phẩm (khi thêm), rồi bật phân loại muốn bán giá Flash,
 * nhập giá Flash và số suất. Lỗi từng ô hiện ngay dưới dòng đó.
 */
function EditDialog({
  slot,
  rules,
  initial,
  exclude,
  onClose,
  onSaved,
}: {
  slot: SellerSlot;
  rules: Overview['rules'];
  initial: FlashProduct | null;
  exclude: string[];
  onClose: () => void;
  onSaved: (data: FlashProduct[]) => void;
}) {
  const [productId, setProductId] = useState<string | null>(initial?.productId ?? null);
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const products = useQuery({
    queryKey: ['seller', 'products', 'flash-pick', q],
    queryFn: () =>
      api<Page<SellerProductRow>>(`${API.market}/shops/me/products`, {
        query: { status: 'ACTIVE', q: q || undefined, pageSize: 8 },
      }),
    enabled: !productId,
    placeholderData: keepPreviousData,
  });
  const detail = useQuery({
    queryKey: ['seller', 'product', productId],
    queryFn: () => api<SellerProduct>(`${API.market}/shops/me/products/${productId}`),
    enabled: !!productId,
  });

  const [rows, setRows] = useState<Record<string, Row>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Điền sẵn: dòng đã đăng ký giữ nguyên; phân loại mới gợi ý giá giảm đúng mức tối thiểu, 10 suất
  useEffect(() => {
    if (!detail.data) return;
    const next: Record<string, Row> = {};
    for (const v of detail.data.variants) {
      const had = initial?.variants.find((x) => x.variantId === v.id);
      next[v.id] = had
        ? { on: true, flashPrice: String(had.flashPrice), quantity: String(had.quantity) }
        : {
            on: !initial && v.available > 0,
            flashPrice: suggest(v.price, rules.minDiscountPercent),
            quantity: String(Math.min(10, v.available)),
          };
    }
    setRows(next);
    setErrors({});
  }, [detail.data, initial, rules.minDiscountPercent]);

  const set = (id: string, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [id]: { ...r[id]!, ...patch } }));
  const chosen = detail.data?.variants.filter((v) => rows[v.id]?.on) ?? [];

  async function save() {
    if (!productId || !chosen.length) return;
    setSaving(true);
    setErrors({});
    const body = {
      startAt: slot.startAt,
      productId,
      variants: chosen.map((v) => ({
        variantId: v.id,
        flashPrice: Number(rows[v.id]!.flashPrice.replace(/\D/g, '')),
        quantity: Number(rows[v.id]!.quantity.replace(/\D/g, '')),
      })),
    };
    try {
      const data = await api<FlashProduct[]>(`${API.market}/shops/me/flash-sales`, {
        method: 'PUT',
        body,
      });
      toast.success(initial ? 'Đã lưu thay đổi.' : 'Đã thêm sản phẩm vào khung.');
      onSaved(data);
    } catch (e) {
      // Lỗi "variants.0.flashPrice" → ô giá Flash của phân loại thứ nhất đã gửi
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        const mapped: Record<string, string> = {};
        for (const [k, msg] of Object.entries(e.fields)) {
          const m = /^variants\.(\d+)\.(\w+)$/.exec(k);
          const v = m ? chosen[Number(m[1])] : undefined;
          mapped[v ? `${v.id}.${m![2]}` : k] = msg;
        }
        setErrors(mapped);
        toast.error('Một vài ô chưa hợp lệ, bạn xem lại nhé.');
      } else {
        toast.error(e instanceof Error ? e.message : 'Chưa lưu được, bạn thử lại.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {initial ? 'Sửa sản phẩm Flash Sale' : 'Thêm sản phẩm Flash Sale'}
          </DialogTitle>
          <DialogDescription>
            Khung {range(slot)}, {dayLabel(slot.startAt).toLowerCase()}. Giá Flash thấp hơn giá bán
            ít nhất {rules.minDiscountPercent}%; số suất không vượt số còn bán được.
          </DialogDescription>
        </DialogHeader>

        {!productId ? (
          <div>
            <div className="relative">
              <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/45" />
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm sản phẩm đang bán của shop…"
                className={cn(inputClass, 'pl-9')}
              />
            </div>
            <ul className="mt-3 max-h-80 divide-y divide-ink/[0.06] overflow-y-auto rounded-lg border border-ink/10">
              {products.isPending ? (
                <li className="p-4">
                  <Skeleton className="h-10" />
                </li>
              ) : (products.data?.items ?? []).length === 0 ? (
                <li className="p-6 text-center text-sm text-ink/55">
                  Không có sản phẩm đang bán phù hợp.
                </li>
              ) : (
                products.data!.items.map((p) => {
                  const added = exclude.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={added}
                        onClick={() => setProductId(p.id)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-page disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-page">
                          {p.image && (
                            <img src={p.image} alt="" className="size-full object-contain" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 text-sm font-medium text-charcoal">
                            {p.name}
                          </span>
                          <span className="text-xs text-ink/55">
                            {formatMoney(p.minPrice)} · còn {p.totalAvailable}
                          </span>
                        </span>
                        {added && <span className="text-xs text-ink/55">Đã có trong khung</span>}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        ) : detail.isPending ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : detail.isError ? (
          <LoadError message={detail.error.message} onRetry={() => void detail.refetch()} />
        ) : (
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="line-clamp-1 text-sm font-semibold text-charcoal">
                {detail.data.name}
              </div>
              {!initial && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => setProductId(null)}
                >
                  Chọn sản phẩm khác
                </Button>
              )}
            </div>
            <div className="space-y-2">
              {detail.data.variants.map((v) => {
                const r = rows[v.id];
                if (!r) return null;
                const price = Number(r.flashPrice.replace(/\D/g, ''));
                return (
                  <div
                    key={v.id}
                    className={cn(
                      'rounded-lg border p-3 transition',
                      r.on ? 'border-navy/30 bg-champagne-50/40' : 'border-ink/10',
                    )}
                  >
                    <label className="flex items-center gap-2.5">
                      <Checkbox
                        checked={r.on}
                        disabled={v.available === 0 && !r.on}
                        onCheckedChange={(on) => set(v.id, { on: on === true })}
                      />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="font-medium text-charcoal">{variantLabel(v)}</span>
                        <span className="ml-2 text-xs text-ink/55">
                          Giá bán {formatMoney(v.price)} · còn {v.available}
                        </span>
                      </span>
                    </label>
                    {r.on && (
                      <div className="mt-2.5 grid grid-cols-2 gap-3 pl-7">
                        <div>
                          <label className="text-xs text-ink/60" htmlFor={`fp-${v.id}`}>
                            Giá Flash (đ)
                            {price > 0 && price < v.price && (
                              <span className="ml-1 text-navy">-{percentOff(price, v.price)}%</span>
                            )}
                          </label>
                          <Input
                            id={`fp-${v.id}`}
                            inputMode="numeric"
                            value={r.flashPrice}
                            onChange={(e) => set(v.id, { flashPrice: e.target.value })}
                            aria-invalid={!!errors[`${v.id}.flashPrice`]}
                            className={cn(inputClass, 'mt-1 h-9')}
                          />
                          {errors[`${v.id}.flashPrice`] && (
                            <p className="mt-1 text-xs text-destructive">
                              {errors[`${v.id}.flashPrice`]}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="text-xs text-ink/60" htmlFor={`fq-${v.id}`}>
                            Số suất
                          </label>
                          <Input
                            id={`fq-${v.id}`}
                            inputMode="numeric"
                            value={r.quantity}
                            onChange={(e) => set(v.id, { quantity: e.target.value })}
                            aria-invalid={!!errors[`${v.id}.quantity`]}
                            className={cn(inputClass, 'mt-1 h-9')}
                          />
                          {errors[`${v.id}.quantity`] && (
                            <p className="mt-1 text-xs text-destructive">
                              {errors[`${v.id}.quantity`]}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {errors.startAt && <p className="mt-2 text-sm text-destructive">{errors.startAt}</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" className="rounded-lg" onClick={onClose}>
            Đóng
          </Button>
          {productId && (
            <Button
              className="rounded-lg"
              disabled={saving || !chosen.length}
              onClick={() => void save()}
            >
              {saving && <IconLoader2 className="animate-spin" />}
              {initial ? 'Lưu thay đổi' : 'Thêm vào khung'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
