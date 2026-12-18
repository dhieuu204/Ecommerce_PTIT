import {
  IconAlertTriangle,
  IconBolt,
  IconCircleCheckFilled,
  IconReceipt,
  IconShoppingCart,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { LoadError } from '@/components/console/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { StatTile } from '@/components/reports/report-parts';
import { Skeleton } from '@/components/ui/skeleton';
import { API, api, getAccessToken } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

interface MonitorItem {
  itemId: string;
  productName: string;
  variantName: string;
  shopName: string;
  image: string | null;
  flashPrice: number;
  price: number;
  quantity: number;
  sold: number;
  activeLines: number;
  normalOrders: number;
  removed: boolean;
}

interface MonitorView {
  slot: { startAt: string; endAt: string; running: boolean };
  items: MonitorItem[];
  totals: { quantity: number; sold: number; activeLines: number; normalOrders: number };
  consistent: boolean;
  at: string;
}

const KEY = ['admin', 'flash-monitor'] as const;
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Nghe sự kiện `flash:changed` của phòng theo dõi; trả trạng thái kết nối để hiện chấm "Trực tiếp" */
function useLiveRefresh(): boolean {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let socket: Socket | null = null;
    let closed = false;
    let timer: number | undefined;
    // Nhiều đơn tới dồn dập: gom lại, tải số liệu tối đa mỗi 300 ms
    const refresh = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void qc.invalidateQueries({ queryKey: KEY });
      }, 300);
    };
    void import('socket.io-client').then(({ io }) => {
      if (closed) return;
      socket = io({
        path: `${API.market}/socket.io`,
        auth: (cb) => cb({ token: getAccessToken() }),
        // Chỉ WebSocket: chạy nhiều bản marketplace mà không có sticky session thì long-polling hỏng (mỗi lần hỏi
        // có thể rơi vào bản khác, không nhận ra phiên). WebSocket là một kết nối giữ nguyên tới một bản.
        transports: ['websocket'],
      });
      socket.on('connect', () => {
        setLive(true);
        socket?.emit('flash-monitor:join');
        refresh();
      });
      socket.on('disconnect', () => setLive(false));
      socket.on('flash:changed', refresh);
    });
    return () => {
      closed = true;
      window.clearTimeout(timer);
      socket?.emit('flash-monitor:leave');
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, [qc]);
  return live;
}

/**
 * Quản trị › Flash Sale › Phòng theo dõi (tài liệu 20): số suất còn lại, đơn giá Flash, đơn giá thường sau khi hết
 * suất của khung đang chạy, cập nhật ngay khi có đơn (Socket.IO), kèm kiểm tra không bán vượt số suất. Dùng khi thử tải.
 */
export function FlashMonitorPage() {
  const live = useLiveRefresh();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => api<MonitorView>(`${API.market}/admin/flash-sales/monitor`),
    // Dự phòng khi mất kết nối realtime
    refetchInterval: live ? 15_000 : 3_000,
  });
  const v = q.data;
  const remaining = v ? v.totals.quantity - v.totals.sold : 0;
  // Thanh dưới "Suất còn lại": phần còn lại, hết suất thì rỗng
  const percent = v && v.totals.quantity ? Math.round((remaining / v.totals.quantity) * 100) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        crumbs={[{ label: 'Nội dung sàn' }, { label: 'Flash Sale', to: '/quan-tri/flash-sale' }]}
        title="Phòng theo dõi Flash Sale"
        actions={
          <span
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium',
              live ? 'bg-emerald-50 text-emerald-700' : 'bg-mist text-ink/60',
            )}
          >
            <span
              className={cn(
                'size-2 rounded-full',
                live ? 'animate-pulse bg-emerald-500' : 'bg-ink/30',
              )}
            />
            {live ? 'Trực tiếp' : 'Đang nối lại…'}
          </span>
        }
      />

      {q.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : q.isError ? (
        <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <p className="text-sm text-ink/60">
            Khung {time(v!.slot.startAt)}–{time(v!.slot.endAt)}
            {v!.slot.running ? ' · đang diễn ra' : ''} · cập nhật {formatDateTime(v!.at)}
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              icon={IconBolt}
              label="Suất còn lại"
              value={`${remaining.toLocaleString('vi-VN')} / ${v!.totals.quantity.toLocaleString('vi-VN')}`}
              hint={
                <span className="mt-2 block h-2 overflow-hidden rounded-full bg-white/30">
                  <span
                    className="block h-full rounded-full bg-white transition-[width] duration-500"
                    style={{ width: `${percent}%` }}
                  />
                </span>
              }
              highlight
            />
            <StatTile
              icon={IconReceipt}
              label="Đơn giá Flash"
              value={v!.totals.activeLines.toLocaleString('vi-VN')}
              hint="Món trong đơn còn hiệu lực"
            />
            <StatTile
              icon={IconShoppingCart}
              label="Đơn giá thường"
              value={v!.totals.normalOrders.toLocaleString('vi-VN')}
              hint="Mua sau khi hết suất"
            />
            <div
              className={cn(
                'flex flex-col justify-center rounded-2xl p-4 md:p-5',
                v!.consistent ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800',
              )}
            >
              <div className="flex items-center gap-2 text-lg font-bold">
                {v!.consistent ? (
                  <IconCircleCheckFilled className="size-6 text-emerald-600" />
                ) : (
                  <IconAlertTriangle className="size-6 text-red-600" />
                )}
                {v!.consistent ? 'Không vượt suất' : 'Số liệu lệch'}
              </div>
              <p className="mt-1 text-xs opacity-80">
                Đã bán {v!.totals.sold} ≤ {v!.totals.quantity} suất và khớp {v!.totals.activeLines}{' '}
                món trong đơn
              </p>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]">
            <h2 className="border-b px-5 py-3.5 font-semibold text-charcoal">
              Theo từng phân loại
            </h2>
            {v!.items.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink/55">
                Khung này chưa có sản phẩm nào.
              </p>
            ) : (
              <ul className="divide-y">
                {v!.items.map((i) => (
                  <li key={i.itemId} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                    <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-mist">
                      {i.image && <img src={i.image} alt="" className="size-full object-contain" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-charcoal">{i.productName}</p>
                      <p className="truncate text-xs text-ink/55">
                        {[i.variantName, i.shopName].filter(Boolean).join(' · ')}
                        {i.removed ? ' · đã gỡ' : ''}
                      </p>
                    </div>
                    <div className="w-32 text-sm">
                      <span className="font-semibold text-navy">{formatMoney(i.flashPrice)}</span>
                      <span className="ml-1 text-xs text-ink/40 line-through">
                        {formatMoney(i.price)}
                      </span>
                    </div>
                    <div className="w-44">
                      <div className="flex justify-between text-xs text-ink/60">
                        <span>
                          Đã bán {i.sold}/{i.quantity}
                        </span>
                        <span>{i.normalOrders} giá thường</span>
                      </div>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-mist">
                        <span
                          className="block h-full rounded-full bg-navy transition-[width] duration-500"
                          style={{ width: `${i.quantity ? (i.sold / i.quantity) * 100 : 0}%` }}
                        />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
