import { IconLoader2, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { FormField, inputClass, SectionCard } from '@/components/console/form-field';
import { NumberInput } from '@/components/console/money-input';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { MY_SHOP_KEY, useMyShop } from '@/hooks/use-my-shop';
import { API, api, ApiError } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { formatDateTime } from '@/lib/format';
import type { MyShop, ShopView } from '@/lib/types';

const textareaClass = 'rounded-lg bg-white focus-visible:border-champagne';

/**
 * Kênh người bán › Cài đặt bán hàng: tạm nghỉ (SHP-09), miễn phí ship (SHP-10), trả lời chat tự động (SHP-11),
 * báo sắp hết hàng (tài liệu 26)
 */
export function SalesSettingsPage() {
  const shop = useMyShop();
  if (shop.isPending) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    );
  }
  if (shop.isError || !shop.data?.shop) {
    return (
      <LoadError
        message={shop.error?.message ?? 'Không tìm thấy shop.'}
        onRetry={() => void shop.refetch()}
      />
    );
  }
  const current = shop.data.shop;
  const locked = shop.data.status !== 'ACTIVE';
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        crumbs={[{ label: 'Shop' }, { label: 'Cài đặt bán hàng' }]}
        title="Cài đặt bán hàng"
      />
      <VacationCard shop={current} locked={locked} />
      <FreeShipCard shop={current} locked={locked} />
      <LowStockCard shop={current} locked={locked} />
      <AutoReplyCard />
    </div>
  );
}

function useSaveShop() {
  const qc = useQueryClient();
  return async (body: object) => {
    const next = await api<MyShop>(`${API.market}/shops/me`, { method: 'PATCH', body });
    qc.setQueryData(MY_SHOP_KEY, next);
    void qc.invalidateQueries({ queryKey: ['public-shop'] });
    return next;
  };
}

/** Giờ Việt Nam cho ô chọn ngày giờ (2026-12-05T08:00) và ngược lại */
const toLocalInput = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16) : '';
const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+07:00`).toISOString() : null);

function VacationCard({ shop, locked }: { shop: ShopView; locked: boolean }) {
  const save = useSaveShop();
  const [on, setOn] = useState(shop.vacationActive);
  const [note, setNote] = useState(shop.vacationNote ?? '');
  const [until, setUntil] = useState(toLocalInput(shop.vacationActive ? shop.vacationUntil : null));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      await save({
        onVacation: on,
        vacationNote: note.trim() || null,
        vacationUntil: on ? fromLocalInput(until) : null,
      });
      toast.success(on ? 'Shop đã chuyển sang tạm nghỉ.' : 'Shop đang bán bình thường.');
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Tạm nghỉ bán"
      description="Người mua vẫn xem hàng và nhắn tin, không đặt được. Đơn đã đặt vẫn phải giao."
      actions={
        shop.vacationActive ? (
          <StatusBadge tone="pending">
            Đang nghỉ{shop.vacationUntil && ` tới ${formatDateTime(shop.vacationUntil)}`}
          </StatusBadge>
        ) : (
          <StatusBadge tone="success">Đang bán</StatusBadge>
        )
      }
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Switch checked={on} disabled={locked} onCheckedChange={setOn} />
          Tạm nghỉ
        </label>
        {on && (
          <>
            <FormField label="Lời nhắn cho người mua" htmlFor="v-note" error={errors.vacationNote}>
              <Textarea
                id="v-note"
                rows={2}
                maxLength={300}
                value={note}
                disabled={locked}
                className={textareaClass}
                onChange={(e) => setNote(e.target.value)}
              />
            </FormField>
            <FormField
              label="Tự bán lại lúc"
              htmlFor="v-until"
              error={errors.vacationUntil}
              hint="Để trống thì nghỉ tới khi bạn tắt."
              className="sm:max-w-xs"
            >
              <Input
                id="v-until"
                type="datetime-local"
                value={until}
                disabled={locked}
                className={inputClass}
                aria-invalid={!!errors.vacationUntil}
                onChange={(e) => setUntil(e.target.value)}
              />
            </FormField>
          </>
        )}
        <Button disabled={busy || locked} onClick={() => void submit()}>
          {busy && <IconLoader2 className="animate-spin" />} Lưu
        </Button>
      </div>
    </SectionCard>
  );
}

function FreeShipCard({ shop, locked }: { shop: ShopView; locked: boolean }) {
  const save = useSaveShop();
  const [on, setOn] = useState(shop.freeShipMinOrder !== null);
  const [min, setMin] = useState<number | null>(shop.freeShipMinOrder);
  const [max, setMax] = useState<number | null>(shop.freeShipMax);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      await save(
        on ? { freeShipMinOrder: min ?? 0, freeShipMax: max } : { freeShipMinOrder: null },
      );
      toast.success(on ? 'Đã bật miễn phí vận chuyển.' : 'Đã tắt miễn phí vận chuyển.');
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Miễn phí vận chuyển"
      description="Shop chịu: trừ vào tiền nhận của từng đơn, không quá tiền hàng. Phí sàn tính như cũ. Đơn bị trả hàng thì shop không được hoàn khoản này."
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Switch checked={on} disabled={locked} onCheckedChange={setOn} />
          Miễn phí vận chuyển cho người mua
        </label>
        {on && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Cho đơn từ"
              htmlFor="f-min"
              error={errors.freeShipMinOrder}
              hint="Tiền hàng sau voucher của shop."
            >
              <NumberInput
                id="f-min"
                value={min}
                onChange={setMin}
                suffix="đ"
                placeholder="0"
                disabled={locked}
                aria-invalid={!!errors.freeShipMinOrder}
              />
            </FormField>
            <FormField
              label="Shop chịu tối đa mỗi đơn"
              htmlFor="f-max"
              error={errors.freeShipMax}
              hint="Để trống thì miễn hết phí."
            >
              <NumberInput
                id="f-max"
                value={max}
                onChange={setMax}
                suffix="đ"
                placeholder="Không giới hạn"
                disabled={locked}
                aria-invalid={!!errors.freeShipMax}
              />
            </FormField>
          </div>
        )}
        <Button disabled={busy || locked} onClick={() => void submit()}>
          {busy && <IconLoader2 className="animate-spin" />} Lưu
        </Button>
      </div>
    </SectionCard>
  );
}

function LowStockCard({ shop, locked }: { shop: ShopView; locked: boolean }) {
  const save = useSaveShop();
  const [on, setOn] = useState(shop.lowStockThreshold !== null);
  const [threshold, setThreshold] = useState<number | null>(shop.lowStockThreshold ?? 5);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(undefined);
    try {
      await save({ lowStockThreshold: on ? (threshold ?? 0) : null });
      toast.success(on ? 'Đã bật báo sắp hết hàng.' : 'Đã tắt báo sắp hết hàng.');
    } catch (e) {
      if (e instanceof ApiError && e.fields.lowStockThreshold) setError(e.fields.lowStockThreshold);
      else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Báo sắp hết hàng"
      description="Khi có đơn làm một phân loại còn bán được xuống tới ngưỡng, shop nhận thông báo một lần. Nhập thêm hàng vượt ngưỡng thì lần sau lại báo."
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Switch checked={on} disabled={locked} onCheckedChange={setOn} />
          Báo khi sắp hết hàng
        </label>
        {on && (
          <FormField
            label="Báo khi còn"
            htmlFor="low-stock"
            error={error}
            hint="Áp dụng cho mọi phân loại của shop."
            className="sm:max-w-xs"
          >
            <NumberInput
              id="low-stock"
              value={threshold}
              onChange={setThreshold}
              suffix="sản phẩm"
              placeholder="5"
              disabled={locked}
              aria-invalid={!!error}
            />
          </FormField>
        )}
        <Button disabled={busy || locked} onClick={() => void submit()}>
          {busy && <IconLoader2 className="animate-spin" />} Lưu
        </Button>
      </div>
    </SectionCard>
  );
}

interface AutoReply {
  welcome: string | null;
  away: { text: string; from: string; to: string } | null;
  faqs: Array<{ question: string; answer: string }>;
}
const AUTO_PATH = `${API.market}/shops/me/auto-reply`;
const AUTO_KEY = ['seller', 'auto-reply'] as const;

function AutoReplyCard() {
  const q = useQuery({ queryKey: AUTO_KEY, queryFn: () => api<AutoReply>(AUTO_PATH) });
  return (
    <SectionCard
      title="Trả lời chat tự động"
      description="Tin gửi tự động có nhãn riêng, tin của khách vẫn tính là chưa đọc."
    >
      {q.isPending ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : q.isError ? (
        <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
      ) : (
        <AutoReplyForm initial={q.data} />
      )}
    </SectionCard>
  );
}

let nextId = 0;

function AutoReplyForm({ initial }: { initial: AutoReply }) {
  const qc = useQueryClient();
  const [welcome, setWelcome] = useState(initial.welcome ?? '');
  const [awayOn, setAwayOn] = useState(!!initial.away);
  const [away, setAway] = useState(initial.away ?? { text: '', from: '22:00', to: '08:00' });
  const [faqs, setFaqs] = useState(() => initial.faqs.map((f) => ({ ...f, id: ++nextId })));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      const saved = await api<AutoReply>(AUTO_PATH, {
        method: 'PUT',
        body: {
          welcome: welcome.trim() || null,
          away: awayOn ? away : null,
          faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })),
        },
      });
      qc.setQueryData(AUTO_KEY, saved);
      toast.success('Đã lưu trả lời tự động.');
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  const patch = (id: number, p: Partial<{ question: string; answer: string }>) =>
    setFaqs(faqs.map((f) => (f.id === id ? { ...f, ...p } : f)));

  return (
    <div className="space-y-6">
      <FormField
        label="Lời chào"
        htmlFor="a-welcome"
        error={errors.welcome}
        hint="Gửi khi khách nhắn lần đầu hoặc sau 24 giờ. Để trống là tắt."
      >
        <Textarea
          id="a-welcome"
          rows={2}
          maxLength={500}
          value={welcome}
          className={textareaClass}
          onChange={(e) => setWelcome(e.target.value)}
        />
      </FormField>

      <div className="space-y-3">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Switch checked={awayOn} onCheckedChange={setAwayOn} />
          Trả lời ngoài giờ làm việc
        </label>
        {awayOn && (
          <>
            <div className="grid gap-4 sm:max-w-sm sm:grid-cols-2">
              <FormField label="Nghỉ từ" htmlFor="a-from" error={errors['away.from']}>
                <Input
                  id="a-from"
                  type="time"
                  value={away.from}
                  className={inputClass}
                  onChange={(e) => setAway({ ...away, from: e.target.value })}
                />
              </FormField>
              <FormField label="Đến" htmlFor="a-to" error={errors['away.to']}>
                <Input
                  id="a-to"
                  type="time"
                  value={away.to}
                  className={inputClass}
                  onChange={(e) => setAway({ ...away, to: e.target.value })}
                />
              </FormField>
            </div>
            <FormField label="Câu trả lời" htmlFor="a-away" required error={errors['away.text']}>
              <Textarea
                id="a-away"
                rows={2}
                maxLength={500}
                value={away.text}
                className={textareaClass}
                aria-invalid={!!errors['away.text']}
                onChange={(e) => setAway({ ...away, text: e.target.value })}
              />
            </FormField>
          </>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <div className="text-sm font-medium text-ink">Câu hỏi thường gặp</div>
          <p className="text-xs text-muted-foreground">
            Khách bấm hoặc gõ đúng câu hỏi thì nhận câu trả lời ngay.
          </p>
        </div>
        {faqs.map((f, i) => {
          const error = errors[`faqs.${i}.question`] ?? errors[`faqs.${i}.answer`];
          return (
            <div key={f.id} className="space-y-2 rounded-xl border p-3">
              <div className="flex gap-2">
                <Input
                  aria-label={`Câu hỏi ${i + 1}`}
                  placeholder="Câu hỏi"
                  maxLength={120}
                  value={f.question}
                  className={inputClass}
                  aria-invalid={!!errors[`faqs.${i}.question`]}
                  onChange={(e) => patch(f.id, { question: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-10 shrink-0"
                  aria-label={`Xóa câu hỏi ${i + 1}`}
                  onClick={() => setFaqs(faqs.filter((x) => x.id !== f.id))}
                >
                  <IconTrash />
                </Button>
              </div>
              <Textarea
                aria-label={`Trả lời ${i + 1}`}
                placeholder="Câu trả lời"
                rows={2}
                maxLength={500}
                value={f.answer}
                className={textareaClass}
                aria-invalid={!!errors[`faqs.${i}.answer`]}
                onChange={(e) => patch(f.id, { answer: e.target.value })}
              />
              {error && (
                <p className="text-xs text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg"
          disabled={faqs.length >= 10}
          onClick={() => setFaqs([...faqs, { id: ++nextId, question: '', answer: '' }])}
        >
          <IconPlus /> Thêm câu hỏi
        </Button>
      </div>

      <Button disabled={busy} onClick={() => void submit()}>
        {busy && <IconLoader2 className="animate-spin" />} Lưu
      </Button>
    </div>
  );
}
