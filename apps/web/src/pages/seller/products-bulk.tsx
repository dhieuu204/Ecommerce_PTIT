import { IconLoader2, IconX } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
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
import { API, api } from '@/lib/api';
import type { BulkResult, SellerGroup } from '@/lib/catalog-types';
import { showApiError } from '@/lib/form';
import { SELLER_PRODUCTS_KEY } from './product-shared';

type Action = 'SHOW' | 'HIDE' | 'PIN' | 'UNPIN' | 'ADD_TO_GROUP' | 'PRICE';

const DONE: Record<Action, string> = {
  SHOW: 'Đã bán lại',
  HIDE: 'Đã ẩn',
  PIN: 'Đã ghim',
  UNPIN: 'Đã bỏ ghim',
  ADD_TO_GROUP: 'Đã thêm vào nhóm',
  PRICE: 'Đã đổi giá',
};

/** Thanh thao tác nhiều sản phẩm (SHP-12), hiện khi có sản phẩm được chọn */
export function ProductsBulkBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<'ADD_TO_GROUP' | 'PRICE' | null>(null);
  const [skipped, setSkipped] = useState<BulkResult['skipped']>([]);

  async function run(action: Action, extra: object = {}): Promise<boolean> {
    setBusy(action);
    try {
      const r = await api<BulkResult>(`${API.market}/shops/me/products/bulk`, {
        method: 'POST',
        body: { ids, action, ...extra },
      });
      if (r.updated > 0) toast.success(`${DONE[action]} ${r.updated} sản phẩm.`);
      setSkipped(r.skipped);
      onClear();
      return true;
    } catch (e) {
      showApiError(e);
      return false;
    } finally {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY }),
        qc.invalidateQueries({ queryKey: ['seller', 'groups'] }),
      ]);
      setBusy(null);
    }
  }

  return (
    <>
      {ids.length > 0 && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 border-t bg-card/95 px-4 py-3 shadow-[0_-8px_24px_-16px_rgba(15,26,61,0.35)] backdrop-blur md:px-5">
          <span className="mr-1 text-sm font-semibold text-charcoal">Đã chọn {ids.length}</span>
          {(
            [
              ['SHOW', 'Bán lại'],
              ['HIDE', 'Ẩn'],
              ['PIN', 'Ghim'],
              ['UNPIN', 'Bỏ ghim'],
            ] as const
          ).map(([action, label]) => (
            <Button
              key={action}
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={!!busy}
              onClick={() => void run(action)}
            >
              {busy === action && <IconLoader2 className="animate-spin" />} {label}
            </Button>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={!!busy}
            onClick={() => setDialog('ADD_TO_GROUP')}
          >
            Thêm vào nhóm
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={!!busy}
            onClick={() => setDialog('PRICE')}
          >
            Tăng giảm giá
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto rounded-lg"
            disabled={!!busy}
            onClick={onClear}
          >
            <IconX /> Bỏ chọn
          </Button>
        </div>
      )}
      <GroupPickDialog
        open={dialog === 'ADD_TO_GROUP'}
        count={ids.length}
        busy={busy === 'ADD_TO_GROUP'}
        onClose={() => setDialog(null)}
        onPick={async (groupId) => {
          if (await run('ADD_TO_GROUP', { groupId })) setDialog(null);
        }}
      />
      <PriceDialog
        open={dialog === 'PRICE'}
        count={ids.length}
        busy={busy === 'PRICE'}
        onClose={() => setDialog(null)}
        onSubmit={async (percent) => {
          if (await run('PRICE', { percent })) setDialog(null);
        }}
      />
      <Dialog open={skipped.length > 0} onOpenChange={(o) => !o && setSkipped([])}>
        <DialogContent className="max-h-[80vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {skipped.length} sản phẩm không đổi được
            </DialogTitle>
            <DialogDescription>Các sản phẩm còn lại đã đổi xong.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y text-sm">
            {skipped.map((s) => (
              <li key={s.id} className="py-2">
                <div className="text-ink">{s.name}</div>
                <div className="text-xs text-muted-foreground">{s.reason}</div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={() => setSkipped([])}>Đóng</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function GroupPickDialog({
  open,
  count,
  busy,
  onClose,
  onPick,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onPick: (groupId: string) => void;
}) {
  const [groupId, setGroupId] = useState('');
  const groups = useQuery({
    queryKey: ['seller', 'groups'],
    queryFn: () => api<SellerGroup[]>(`${API.market}/shops/me/groups`),
    enabled: open,
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6 text-charcoal">Thêm {count} sản phẩm vào nhóm</DialogTitle>
          <DialogDescription>
            <Link to="/kenh-nguoi-ban/trang-shop?tab=nhom-hang" className="text-navy underline">
              Quản lý nhóm hàng
            </Link>
          </DialogDescription>
        </DialogHeader>
        <FormField label="Nhóm hàng" htmlFor="bulk-group">
          <select
            id="bulk-group"
            className={nativeSelectClass}
            value={groupId}
            disabled={groups.isPending}
            onChange={(e) => setGroupId(e.target.value)}
          >
            <option value="">Chọn nhóm</option>
            {groups.data?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.products.length})
              </option>
            ))}
          </select>
        </FormField>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={busy || !groupId} onClick={() => onPick(groupId)}>
            {busy && <IconLoader2 className="animate-spin" />} Thêm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PriceDialog({
  open,
  count,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (percent: number) => void;
}) {
  const [direction, setDirection] = useState<'DOWN' | 'UP'>('DOWN');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(value);
    const max = direction === 'DOWN' ? 90 : 500;
    if (!/^\d+$/.test(value) || n < 1 || n > max) {
      return setError(`Nhập số nguyên từ 1 đến ${max}.`);
    }
    onSubmit(direction === 'DOWN' ? -n : n);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">Tăng giảm giá {count} sản phẩm</DialogTitle>
            <DialogDescription>
              Đổi giá mọi phân loại, làm tròn tới nghìn đồng. Giá gốc không còn lớn hơn giá bán thì
              bỏ.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[8rem_1fr] gap-3">
            <FormField label="Kiểu" htmlFor="bulk-direction">
              <select
                id="bulk-direction"
                className={nativeSelectClass}
                value={direction}
                onChange={(e) => {
                  setDirection(e.target.value as 'DOWN' | 'UP');
                  setError('');
                }}
              >
                <option value="DOWN">Giảm</option>
                <option value="UP">Tăng</option>
              </select>
            </FormField>
            <FormField label="Phần trăm" htmlFor="bulk-percent" error={error}>
              <Input
                id="bulk-percent"
                inputMode="numeric"
                maxLength={3}
                placeholder="10"
                value={value}
                className={inputClass}
                aria-invalid={!!error}
                onChange={(e) => {
                  setValue(e.target.value.trim());
                  setError('');
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <IconLoader2 className="animate-spin" />} Đổi giá
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
