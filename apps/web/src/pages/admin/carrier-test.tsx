import {
  IconArrowBackUp,
  IconCircleCheck,
  IconCircleX,
  IconFlask,
  IconHomeCheck,
  IconLoader2,
  IconPackageOff,
  IconRefresh,
  IconTruck,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import {
  SandboxChip,
  ShipmentStatusBadge,
  SimulatedChip,
} from '@/components/orders/shipment-parts';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useMarketConfig } from '@/hooks/use-public-config';
import { API, ApiError, api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { SimulatorEvent, SimulatorRow } from '@/lib/order-types';

const key = ['admin', 'carrier-test'] as const;

const EVENT: Record<
  SimulatorEvent,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    variant: 'default' | 'outline' | 'destructive';
  }
> = {
  PICKED: { label: 'Đã lấy hàng', icon: IconTruck, variant: 'default' },
  DELIVERED: { label: 'Đã giao', icon: IconCircleCheck, variant: 'default' },
  DELIVERY_FAILED: { label: 'Giao thất bại', icon: IconCircleX, variant: 'outline' },
  RETURN: { label: 'Hoàn hàng', icon: IconArrowBackUp, variant: 'outline' },
  RETURNED: { label: 'Đã hoàn về shop', icon: IconHomeCheck, variant: 'default' },
  LOST: { label: 'Thất lạc / hư hỏng', icon: IconPackageOff, variant: 'destructive' },
};

/**
 * Quản trị › Thử GHN (SHIP-03, bộ quyền SUPPORT). GHN môi trường dev không tự chuyển trạng thái vận đơn theo hành
 * trình giao hàng và không có API để chuyển thay, nên admin bấm các mốc thay cho GHN; mỗi lần bấm đi đúng đường xử lý
 * như tin GHN báo về (webhook) và được ghi nhật ký. Sàn chạy mô phỏng (chưa có GHN_TOKEN) cũng dùng trang này.
 * GHN chính thức thì API trả 404, trang báo không dùng được.
 */
export function CarrierTestPage() {
  const qc = useQueryClient();
  const shipping = useMarketConfig()?.shipping;
  const list = useQuery({
    queryKey: key,
    queryFn: () => api<SimulatorRow[]>(`${API.market}/admin/carrier-simulator`),
    refetchInterval: 15_000,
    retry: false,
  });
  const step = useMutation({
    mutationFn: ({ row, event }: { row: SimulatorRow; event: SimulatorEvent }) =>
      api<SimulatorRow | null>(`${API.market}/admin/carrier-simulator/${row.id}/events`, {
        method: 'POST',
        body: { event },
      }),
    onSuccess: (_r, { row, event }) => {
      toast.success(`${row.ghnCode}: ${EVENT[event].label}`);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => {
      toast.error(e.message);
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  const officialGhn = list.error instanceof ApiError && list.error.status === 404;
  const sandbox = !!shipping?.sandbox;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Hỗ trợ' }, { label: 'Thử GHN' }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            Thử GHN {sandbox ? <SandboxChip /> : <SimulatedChip />}
          </span>
        }
        description={
          sandbox
            ? 'Vận đơn được tạo thật trên GHN môi trường dev, nhưng GHN dev không tự chuyển trạng thái theo hành trình giao hàng. Bấm các mốc thay cho GHN; mỗi lần bấm đi đúng đường xử lý như tin GHN báo về.'
            : 'Chưa nối GHN: bấm các mốc giao hàng thay cho GHN. Mỗi lần bấm đi đúng đường xử lý như tin GHN báo về.'
        }
        actions={
          <Button variant="outline" onClick={() => list.refetch()} disabled={list.isFetching}>
            <IconRefresh className={list.isFetching ? 'size-4 animate-spin' : 'size-4'} /> Tải lại
          </Button>
        }
      />
      <div className="mb-4 flex gap-3 rounded-xl border border-champagne/40 bg-champagne-50 px-4 py-3 text-sm text-charcoal">
        <IconFlask className="mt-0.5 size-5 shrink-0 text-navy" />
        <p>
          Hành trình vận đơn ghi rõ mốc nào bấm ở trang này, và mỗi lần bấm được ghi vào Nhật ký
          thao tác. Giao thất bại đủ số lần cấu hình thì vận đơn tự chuyển sang hoàn hàng. Vận đơn
          đã giao, đã hoàn về hoặc đã hủy không còn hiện ở đây.
        </p>
      </div>
      <div className="rounded-xl border bg-card">
        {list.isPending ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : officialGhn ? (
          <EmptyState
            icon={IconTruck}
            title="Đang dùng GHN chính thức"
            text="Trạng thái vận đơn do GHN báo về, không bấm thay được."
          />
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => list.refetch()} />
        ) : list.data.length === 0 ? (
          <EmptyState
            icon={IconTruck}
            title="Không có vận đơn đang chạy"
            text="Vận đơn hiện ở đây sau khi người bán bấm “Xác nhận và giao cho GHN”."
          />
        ) : (
          <ul className="divide-y">
            {list.data.map((r) => (
              <li
                key={r.id}
                className="grid gap-3 px-4 py-4 md:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-center"
              >
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-navy">{r.ghnCode}</span>
                    <ShipmentStatusBadge status={r.status} />
                    {r.type === 'RETURN' && (
                      <span className="rounded-md bg-champagne-50 px-1.5 text-xs font-semibold text-charcoal">
                        Hàng trả về shop
                      </span>
                    )}
                    {r.failedAttempts > 0 && (
                      <span className="text-xs text-ink/70">thất bại {r.failedAttempts} lần</span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-ink/70">
                    {r.type === 'RETURN' ? 'Người mua' : r.shopName} →{' '}
                    <span className="font-medium text-ink">{r.receiverName}</span>, {r.address}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Đơn{' '}
                    <Link
                      to={`/quan-tri/don-hang?q=${encodeURIComponent(r.shopOrderCode)}`}
                      className="text-navy hover:underline"
                    >
                      {r.shopOrderCode}
                    </Link>{' '}
                    · tạo {formatDateTime(r.createdAt)}
                    {r.codAmount > 0 && <> · thu hộ {formatMoney(r.codAmount)}</>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {r.actions.map((ev) => {
                    const e = EVENT[ev];
                    const busy =
                      step.isPending &&
                      step.variables?.row.id === r.id &&
                      step.variables.event === ev;
                    return (
                      <Button
                        key={ev}
                        size="sm"
                        variant={e.variant}
                        disabled={step.isPending}
                        onClick={() => step.mutate({ row: r, event: ev })}
                      >
                        {busy ? (
                          <IconLoader2 className="size-4 animate-spin" />
                        ) : (
                          <e.icon className="size-4" />
                        )}
                        {e.label}
                      </Button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
