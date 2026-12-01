import { IconArrowDown, IconArrowUp, IconLoader2, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { inputClass } from '@/components/console/form-field';
import { NumberInput } from '@/components/console/money-input';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { API, api, ApiError } from '@/lib/api';
import type { AdminCategory, SpecField } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import { DEFAULT_PRICE_RANGES, priceRangeLabel } from '@/lib/price-range';

/** Khớp giới hạn ở category.dto.ts của marketplace */
const MAX_FIELDS = 30;
const MAX_RANGES = 6;

interface FieldRow {
  id: number;
  /** Mã ô đang có; ô mới chưa có mã */
  key?: string;
  label: string;
  /** Mỗi dòng một giá trị; trống = gõ tự do */
  options: string;
  /** Đang bật "Chọn trong danh sách" */
  pick: boolean;
  filterable: boolean;
}
interface RangeRow {
  id: number;
  min: number | null;
  max: number | null;
}

let nextId = 0;
const fieldRow = (f?: SpecField): FieldRow => ({
  id: ++nextId,
  key: f?.key,
  label: f?.label ?? '',
  options: (f?.options ?? []).join('\n'),
  pick: (f?.options?.length ?? 0) > 0,
  filterable: f?.filterable ?? false,
});

/** Mẫu thông số và mức giá lọc của một danh mục (CAT-06). Danh mục con để trống thì theo danh mục cha */
export function CategorySetupDialog({
  category,
  parent,
  onClose,
  onSaved,
}: {
  category: AdminCategory | null;
  parent: AdminCategory | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={!!category} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        {category && (
          <SetupForm
            key={category.id}
            category={category}
            parent={parent}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SetupForm({
  category,
  parent,
  onClose,
  onSaved,
}: {
  category: AdminCategory;
  parent: AdminCategory | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [fields, setFields] = useState<FieldRow[]>(() => category.specTemplate.map(fieldRow));
  const [ranges, setRanges] = useState<RangeRow[]>(() =>
    category.priceRanges.map((r) => ({ id: ++nextId, min: r.min ?? null, max: r.max ?? null })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const edit = (next: FieldRow[]) => {
    setFields(next);
    setErrors({});
  };
  const patchField = (id: number, p: Partial<FieldRow>) =>
    edit(fields.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...fields];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    edit(next);
  };
  const patchRange = (id: number, p: Partial<RangeRow>) => {
    setRanges(ranges.map((r) => (r.id === id ? { ...r, ...p } : r)));
    setErrors({});
  };

  async function save() {
    const missing: Record<string, string> = {};
    fields.forEach((f, i) => {
      if (!f.label.trim()) missing[`specTemplate.${i}.label`] = 'Vui lòng nhập tên thông số.';
    });
    if (Object.keys(missing).length) return setErrors(missing);
    setBusy(true);
    try {
      await api(`${API.market}/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: {
          specTemplate: fields.map((f) => ({
            ...(f.key ? { key: f.key } : {}),
            label: f.label.trim(),
            options: f.options
              .split('\n')
              .map((o) => o.trim())
              .filter(Boolean),
            filterable: f.filterable,
          })),
          priceRanges: ranges.map((r) => ({
            ...(r.min !== null ? { min: r.min } : {}),
            ...(r.max !== null ? { max: r.max } : {}),
          })),
        },
      });
      await Promise.all([
        onSaved(),
        // Mẫu ở form đăng hàng và bộ lọc ở trang danh mục
        queryClient.invalidateQueries({ queryKey: ['categories'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
      toast.success(`Đã lưu thông số và mức giá của "${category.name}".`);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  const inherited = parent?.specTemplate ?? [];
  const inheritedRanges = parent?.priceRanges.length ? parent.priceRanges : DEFAULT_PRICE_RANGES;

  return (
    <div className="space-y-6">
      <DialogHeader className="text-left">
        <DialogTitle className="pr-6 text-charcoal">
          Thông số và mức giá lọc của "{category.name}"
        </DialogTitle>
        <DialogDescription>
          {parent
            ? `Để trống thì dùng theo danh mục "${parent.name}".`
            : 'Các danh mục con chưa đặt riêng sẽ dùng theo.'}
        </DialogDescription>
      </DialogHeader>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-charcoal">Mẫu thông số</h3>
        {fields.length === 0 && (
          <p className="rounded-lg bg-ivory px-3 py-2.5 text-sm text-muted-foreground">
            {inherited.length > 0 ? (
              <>Đang theo danh mục cha: {inherited.map((f) => f.label).join(', ')}.</>
            ) : (
              'Chưa có ô nào, người bán tự thêm thông số.'
            )}
          </p>
        )}
        <ol className="space-y-2.5">
          {fields.map((f, i) => {
            const error =
              errors[`specTemplate.${i}.label`] ??
              Object.entries(errors).find(([k]) => k.startsWith(`specTemplate.${i}.`))?.[1];
            return (
              <li key={f.id} className="rounded-xl border p-3">
                <div className="flex items-center gap-1.5">
                  <Input
                    aria-label="Tên thông số"
                    placeholder="Ví dụ: RAM"
                    maxLength={60}
                    value={f.label}
                    className={inputClass}
                    aria-invalid={!!error}
                    onChange={(e) => patchField(f.id, { label: e.target.value })}
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Đưa lên"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <IconArrowUp />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Đưa xuống"
                    disabled={i === fields.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <IconArrowDown />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Xóa ${f.label}`}
                    onClick={() => edit(fields.filter((x) => x.id !== f.id))}
                  >
                    <IconTrash />
                  </Button>
                </div>
                {error && (
                  <p className="mt-1 text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Switch
                      checked={f.filterable}
                      onCheckedChange={(v) => patchField(f.id, { filterable: v })}
                    />
                    Cho người mua lọc
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Switch
                      checked={f.pick}
                      onCheckedChange={(v) =>
                        patchField(f.id, { pick: v, ...(v ? {} : { options: '' }) })
                      }
                    />
                    Chọn trong danh sách
                  </label>
                </div>
                {f.pick && (
                  <Textarea
                    aria-label={`Danh sách giá trị của ${f.label || 'thông số'}`}
                    rows={3}
                    placeholder="Mỗi dòng một giá trị"
                    value={f.options}
                    className="mt-2 rounded-lg bg-white text-sm focus-visible:border-champagne"
                    onChange={(e) => patchField(f.id, { options: e.target.value })}
                  />
                )}
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-lg"
            disabled={fields.length >= MAX_FIELDS}
            onClick={() => edit([...fields, fieldRow()])}
          >
            <IconPlus /> Thêm ô thông số
          </Button>
          {fields.length === 0 && inherited.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-lg text-navy"
              onClick={() => edit(inherited.map(fieldRow))}
            >
              Chép từ danh mục cha để sửa
            </Button>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-charcoal">Mức giá lọc nhanh</h3>
        {ranges.length === 0 && (
          <p className="rounded-lg bg-ivory px-3 py-2.5 text-sm text-muted-foreground">
            Đang dùng: {inheritedRanges.map(priceRangeLabel).join(', ')}.
          </p>
        )}
        {ranges.map((r, i) => {
          const error = Object.entries(errors).find(([k]) =>
            new RegExp(`^priceRanges\\.${i}(\\.|$)`).test(k),
          )?.[1];
          return (
            <div key={r.id}>
              <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <NumberInput
                  aria-label="Giá từ"
                  value={r.min}
                  onChange={(v) => patchRange(r.id, { min: v })}
                  suffix="đ"
                  maxDigits={10}
                  placeholder="Từ"
                  aria-invalid={!!error}
                />
                <NumberInput
                  aria-label="Giá đến"
                  value={r.max}
                  onChange={(v) => patchRange(r.id, { max: v })}
                  suffix="đ"
                  maxDigits={10}
                  placeholder="Đến"
                  aria-invalid={!!error}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Xóa mức giá"
                  onClick={() => {
                    setRanges(ranges.filter((x) => x.id !== r.id));
                    setErrors({});
                  }}
                >
                  <IconTrash />
                </Button>
              </div>
              {error && (
                <p className="mt-1 text-xs text-destructive" role="alert">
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
          disabled={ranges.length >= MAX_RANGES}
          onClick={() => setRanges([...ranges, { id: ++nextId, min: null, max: null }])}
        >
          <IconPlus /> Thêm mức giá
        </Button>
      </section>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button type="button" className="min-w-28" disabled={busy} onClick={() => void save()}>
          {busy && <IconLoader2 className="animate-spin" />} Lưu
        </Button>
      </DialogFooter>
    </div>
  );
}
