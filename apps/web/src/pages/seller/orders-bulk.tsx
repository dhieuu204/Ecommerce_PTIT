import { IconFileSpreadsheet, IconLoader2, IconX } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
import { downloadFile } from '@/lib/download';
import { showApiError } from '@/lib/form';
import type { ShopOrderStatus } from '@/lib/order-types';
import { sellerOrdersKey } from './orders-key';

interface BulkConfirmResult {
  confirmed: number;
  failed: Array<{ id: string; code: string; reason: string }>;
}

/** Xác nhận nhiều đơn một lần (SHP-12), hiện khi có đơn được chọn ở tab Chờ xác nhận */
export function OrdersBulkBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<BulkConfirmResult['failed']>([]);

  async function confirm() {
    setBusy(true);
    try {
      const r = await api<BulkConfirmResult>(`${API.market}/shops/me/orders/bulk-confirm`, {
        method: 'POST',
        body: { ids },
      });
      if (r.confirmed > 0) toast.success(`Đã xác nhận ${r.confirmed} đơn và tạo vận đơn.`);
      setFailed(r.failed);
      onClear();
    } catch (e) {
      showApiError(e);
    } finally {
      await qc.invalidateQueries({ queryKey: sellerOrdersKey });
      setBusy(false);
    }
  }

  return (
    <>
      {ids.length > 0 && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 border-t bg-card/95 px-4 py-3 shadow-[0_-8px_24px_-16px_rgba(15,26,61,0.35)] backdrop-blur md:px-5">
          <span className="mr-1 text-sm font-semibold text-charcoal">Đã chọn {ids.length} đơn</span>
          <Button className="rounded-lg" disabled={busy} onClick={() => void confirm()}>
            {busy && <IconLoader2 className="animate-spin" />} Xác nhận và giao cho GHN
          </Button>
          <Button variant="ghost" className="ml-auto rounded-lg" disabled={busy} onClick={onClear}>
            <IconX /> Bỏ chọn
          </Button>
        </div>
      )}
      <Dialog open={failed.length > 0} onOpenChange={(o) => !o && setFailed([])}>
        <DialogContent className="max-h-[80vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6 text-charcoal">
              {failed.length} đơn chưa xác nhận được
            </DialogTitle>
            <DialogDescription>Các đơn còn lại đã xác nhận xong.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y text-sm">
            {failed.map((f) => (
              <li key={f.id} className="py-2">
                <div className="font-medium text-ink">{f.code || 'Đơn đã chọn'}</div>
                <div className="text-xs text-muted-foreground">{f.reason}</div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={() => setFailed([])}>Đóng</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const STATUSES: Array<[ShopOrderStatus, string]> = [
  ['TO_CONFIRM', 'Chờ xác nhận'],
  ['CONFIRMED', 'Chờ lấy hàng'],
  ['SHIPPING', 'Đang giao'],
  ['DELIVERED', 'Đã giao'],
  ['COMPLETED', 'Hoàn tất'],
  ['CANCELLED', 'Đã hủy'],
  ['FAILED', 'Giao thất bại'],
];

/** Ngày theo giờ Việt Nam, lùi `back` ngày */
const vnDay = (back = 0) =>
  new Date(Date.now() + 7 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);

/** Xuất Excel đơn theo khoảng ngày và trạng thái (SHP-12) */
export function ExportOrdersButton() {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(vnDay(29));
  const [to, setTo] = useState(vnDay());
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!from || !to || from > to) return setError('Ngày đầu phải trước hoặc bằng ngày cuối.');
    setBusy(true);
    try {
      const query = new URLSearchParams({ from, to, ...(status ? { status } : {}) });
      await downloadFile(
        `${API.market}/shops/me/orders/export?${query.toString()}`,
        `don-hang-${from}-${to}.xlsx`,
      );
      setOpen(false);
    } catch {
      setError('Chưa tải được. Khoảng ngày tối đa 366 ngày và 5.000 đơn.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="h-10 rounded-lg" onClick={() => setOpen(true)}>
        <IconFileSpreadsheet /> Xuất Excel
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
            <DialogHeader className="text-left">
              <DialogTitle className="pr-6 text-charcoal">Xuất Excel đơn hàng</DialogTitle>
              <DialogDescription>Mỗi sản phẩm trong đơn là một dòng.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Đặt từ ngày" htmlFor="ex-from">
                <Input
                  id="ex-from"
                  type="date"
                  value={from}
                  className={inputClass}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setError('');
                  }}
                />
              </FormField>
              <FormField label="Đến ngày" htmlFor="ex-to">
                <Input
                  id="ex-to"
                  type="date"
                  value={to}
                  className={inputClass}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setError('');
                  }}
                />
              </FormField>
            </div>
            <FormField label="Trạng thái" htmlFor="ex-status" error={error}>
              <select
                id="ex-status"
                className={nativeSelectClass}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Mọi trạng thái</option>
                {STATUSES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <IconLoader2 className="animate-spin" />} Tải file
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
