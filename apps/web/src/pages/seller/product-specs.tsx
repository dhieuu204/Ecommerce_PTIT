import { IconLoader2, IconPlus, IconSparkles, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { FormField, inputClass, nativeSelectClass } from '@/components/console/form-field';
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
import { API, api, ApiError } from '@/lib/api';
import type { SellerBrand, SellerProduct, SpecField } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import { customRows, rowOfField, setField, suggestBrand, type SpecRow } from '@/lib/specs';
import { newKey } from './product-variants';

const BRANDS_PATH = `${API.market}/shops/me/brands`;
const BRANDS_KEY = ['seller', 'brands'] as const;

/** Khớp MAX_SPECS, SPEC_LABEL_MAX, SPEC_VALUE_MAX ở marketplace */
const MAX_SPECS = 40;
const LABEL_MAX = 60;
const VALUE_MAX = 200;

export function useSpecTemplate(categoryId: string) {
  return useQuery({
    queryKey: ['categories', categoryId, 'specs'],
    queryFn: () => api<SpecField[]>(`${API.market}/categories/${categoryId}/specs`),
    enabled: !!categoryId,
    staleTime: 60_000,
  });
}

// ----- Thương hiệu (CAT-05) -----

/** Chọn thương hiệu; chưa có thì đề xuất, dùng được ngay cho hàng của shop, hiện ra sàn khi được duyệt */
export function BrandField({
  value,
  onChange,
  productName,
  current,
  error,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  productName: string;
  /** Hãng sản phẩm đang gắn: giữ được dù sàn đã ngừng dùng */
  current?: SellerProduct['brand'];
  error?: string;
}) {
  const brands = useQuery({
    queryKey: BRANDS_KEY,
    queryFn: () => api<SellerBrand[]>(BRANDS_PATH),
  });
  const [proposing, setProposing] = useState(false);
  const list = useMemo(
    () => [...(brands.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [brands.data],
  );
  const suggested = value ? null : suggestBrand(productName, brands.data ?? []);
  const chosen = list.find((b) => b.id === value);
  const keptHidden = current && current.id === value && !chosen && brands.isSuccess;

  return (
    <FormField
      label="Thương hiệu"
      htmlFor="brand"
      error={error}
      hint={
        chosen?.status === 'PENDING' ? (
          'Đang chờ sàn duyệt. Duyệt xong thương hiệu mới hiện ra cho người mua.'
        ) : keptHidden ? (
          'Sàn đã ngừng dùng thương hiệu này nên không hiện ra cho người mua.'
        ) : suggested ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 font-medium text-navy hover:underline"
            onClick={() => onChange(suggested.id)}
          >
            <IconSparkles className="size-3.5" /> Chọn {suggested.name} theo tên sản phẩm
          </button>
        ) : undefined
      }
    >
      <div className="flex gap-2">
        <select
          id="brand"
          className={nativeSelectClass}
          value={value ?? ''}
          disabled={brands.isPending}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Không có thương hiệu</option>
          {keptHidden && <option value={current.id}>{current.name} (ngừng dùng)</option>}
          {list.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {b.status === 'PENDING' ? ' (chờ duyệt)' : ''}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0 rounded-lg"
          onClick={() => setProposing(true)}
        >
          <IconPlus /> Đề xuất
        </Button>
      </div>
      <ProposeDialog
        open={proposing}
        onClose={() => setProposing(false)}
        onProposed={(b) => onChange(b.id)}
      />
    </FormField>
  );
}

function ProposeDialog({
  open,
  onClose,
  onProposed,
}: {
  open: boolean;
  onClose: () => void;
  onProposed: (b: SellerBrand) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setName('');
    setError('');
    onClose();
  };

  async function submit() {
    if (name.trim().length < 2) return setError('Tên thương hiệu từ 2 đến 40 ký tự.');
    setBusy(true);
    try {
      const brand = await api<SellerBrand>(BRANDS_PATH, {
        method: 'POST',
        body: { name: name.trim() },
      });
      queryClient.setQueryData<SellerBrand[]>(BRANDS_KEY, (old) => [
        ...(old ?? []).filter((b) => b.id !== brand.id),
        brand,
      ]);
      onProposed(brand);
      toast.success(`Đã gửi đề xuất thương hiệu ${brand.name}.`);
      close();
    } catch (e) {
      if (e instanceof ApiError && (e.code.startsWith('BRAND_') || e.fields.name)) {
        setError(e.fields.name ?? e.message);
      } else showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && close()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        {/* Không dùng <form>: hộp thoại nằm trong form sản phẩm */}
        <div className="space-y-5">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">Đề xuất thương hiệu</DialogTitle>
            <DialogDescription>
              Gắn được ngay cho hàng của bạn, hiện ra cho người mua sau khi sàn duyệt.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Tên thương hiệu" htmlFor="propose-brand" required error={error}>
            <Input
              id="propose-brand"
              maxLength={40}
              value={name}
              className={inputClass}
              aria-invalid={!!error}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                void submit();
              }}
            />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Hủy
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submit()}>
              {busy && <IconLoader2 className="animate-spin" />} Gửi đề xuất
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ----- Thông số (CAT-06) -----

export type SpecErrors = Record<string, { label?: string; value?: string }>;

/** Các ô theo mẫu của danh mục, rồi các dòng tự thêm */
export function SpecEditor({
  categoryId,
  rows,
  errors,
  onChange,
}: {
  categoryId: string;
  rows: SpecRow[];
  /** Lỗi theo mã dòng */
  errors: SpecErrors;
  onChange: (rows: SpecRow[]) => void;
}) {
  const template = useSpecTemplate(categoryId);
  if (!categoryId) {
    return <p className="text-sm text-muted-foreground">Chọn danh mục để hiện các ô thông số.</p>;
  }
  if (template.isPending) {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    );
  }
  if (template.isError) {
    return <LoadError message={template.error.message} onRetry={() => void template.refetch()} />;
  }
  const fields = template.data;
  const custom = customRows(rows, fields);
  const patch = (id: string, next: Partial<SpecRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...next } : r)));

  return (
    <div className="space-y-6">
      {fields.length > 0 && (
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          {fields.map((f) => {
            const row = rowOfField(rows, f);
            const error = row && (errors[row.id]?.value ?? errors[row.id]?.label);
            const id = `spec-${f.key}`;
            const set = (value: string) => onChange(setField(rows, f, value, newKey()));
            return (
              <FormField key={f.key} label={f.label} htmlFor={id} error={error}>
                {f.options?.length ? (
                  <select
                    id={id}
                    className={nativeSelectClass}
                    value={row?.value ?? ''}
                    aria-invalid={!!error}
                    onChange={(e) => set(e.target.value)}
                  >
                    <option value="">Không có</option>
                    {row?.value && !f.options.includes(row.value) && (
                      <option value={row.value}>{row.value} (không còn trong danh sách)</option>
                    )}
                    {f.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={id}
                    maxLength={VALUE_MAX}
                    value={row?.value ?? ''}
                    className={inputClass}
                    aria-invalid={!!error}
                    onChange={(e) => set(e.target.value)}
                  />
                )}
              </FormField>
            );
          })}
        </div>
      )}

      <div className="space-y-2.5">
        <div className="text-sm font-medium text-ink">Thông số khác</div>
        {custom.map((r) => {
          const e = errors[r.id];
          return (
            <div key={r.id}>
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2">
                <Input
                  aria-label="Tên thông số"
                  placeholder="Tên, ví dụ Chất liệu"
                  maxLength={LABEL_MAX}
                  value={r.label}
                  className={inputClass}
                  aria-invalid={!!e?.label}
                  // Đổi tên ô của danh mục cũ thì thành dòng tự thêm
                  onChange={(ev) => patch(r.id, { label: ev.target.value, key: undefined })}
                />
                <Input
                  aria-label="Giá trị thông số"
                  placeholder="Giá trị, ví dụ Titan"
                  maxLength={VALUE_MAX}
                  value={r.value}
                  className={inputClass}
                  aria-invalid={!!e?.value}
                  onChange={(ev) => patch(r.id, { value: ev.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-10"
                  aria-label="Xóa dòng"
                  onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
                >
                  <IconTrash />
                </Button>
              </div>
              {(e?.label ?? e?.value) && (
                <p className="mt-1 text-xs text-destructive" role="alert">
                  {e?.label ?? e?.value}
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
          disabled={rows.length >= MAX_SPECS}
          onClick={() => onChange([...rows, { id: newKey(), label: '', value: '' }])}
        >
          <IconPlus /> Thêm thông số
        </Button>
      </div>
    </div>
  );
}
