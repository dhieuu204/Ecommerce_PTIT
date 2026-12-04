import {
  IconAlertTriangle,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconClockHour4,
  IconDatabase,
  IconLoader2,
  IconRefresh,
  IconRepeat,
  IconSend,
} from '@tabler/icons-react';
import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import type { SystemHealth } from '@/lib/admin-types';
import { API, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Sức khỏe hệ thống (tài liệu 22). Trang gọi thẳng từng service mỗi 5 giây, không đi qua RabbitMQ hay
 * marketplace, để vẫn xem được khi một trong số đó gặp sự cố. Tab bị ẩn thì ngừng gọi.
 */
const SERVICES = [
  { key: 'user', label: 'Người dùng', name: 'user-service', prefix: API.user },
  { key: 'market', label: 'Sàn', name: 'marketplace-service', prefix: API.market },
  { key: 'payment', label: 'Thanh toán', name: 'payment-service', prefix: API.payment },
  { key: 'approval', label: 'Duyệt', name: 'approval-service', prefix: API.approval },
] as const;
type ServiceDef = (typeof SERVICES)[number];

const POLL_MS = 5000;
/** Tin trong outbox chờ quá bấy nhiêu giây thì báo vàng (bình thường được gửi trong vài giây) */
const OUTBOX_STALE_SECONDS = 60;
/** Bản service không trả lời quá bấy nhiêu giây thì thôi hiện trong danh sách bản */
const INSTANCE_FORGET_MS = 60_000;

const WEB_VERSION: string | null = import.meta.env.VITE_APP_VERSION || null;
const KEY = ['admin', 'system-health'] as const;

type Level = 'ok' | 'warn' | 'down';

/** Mức và danh sách vấn đề của một service; không trả lời được thì là đỏ */
function assess(h: SystemHealth | undefined, failed: boolean): { level: Level; issues: string[] } {
  if (failed || !h) return { level: 'down', issues: ['Không trả lời.'] };
  const issues: string[] = [];
  if (!h.database.ok) return { level: 'down', issues: [`Database lỗi: ${h.database.error}`] };
  if (!h.rabbitmq.connected) issues.push('Chưa kết nối RabbitMQ.');
  else if (h.rabbitmq.error) issues.push(`RabbitMQ: ${h.rabbitmq.error}`);
  const failedMsgs = h.rabbitmq.queues.reduce((s, q) => s + q.failed, 0);
  if (failedMsgs > 0) issues.push(`${failedMsgs} tin trong hàng lỗi.`);
  const noConsumer = h.rabbitmq.queues.filter((q) => q.consumers === 0);
  if (h.rabbitmq.connected && noConsumer.length > 0) {
    issues.push(`${noConsumer.length} hàng đợi không có bản nào nhận.`);
  }
  const oldest = h.outbox?.oldestPendingAt;
  if (oldest && ageSeconds(oldest, h.checkedAt) > OUTBOX_STALE_SECONDS) {
    issues.push(`Outbox có tin chờ gửi quá ${OUTBOX_STALE_SECONDS} giây.`);
  }
  if (h.jobs.error && h.database.ok) issues.push(`Job hẹn giờ: ${h.jobs.error}`);
  if (h.jobs.items.length > 0 && !h.jobs.running) issues.push('pg-boss chưa bật, job không chạy.');
  const failedJobs = h.jobs.items.filter((j) => j.failed24h > 0).length;
  if (failedJobs > 0) issues.push(`${failedJobs} job lỗi trong 24 giờ.`);
  return { level: issues.length ? 'warn' : 'ok', issues };
}

const ageSeconds = (iso: string, now: string | number = Date.now()) =>
  Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 1000));

function ago(iso: string, now?: string): string {
  const s = ageSeconds(iso, now);
  if (s < 60) return `${s} giây trước`;
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86_400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86_400)} ngày trước`;
}

function duration(seconds: number): string {
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút`;
  return `${seconds} giây`;
}

const shortVersion = (v: string | null) => (v ? v.slice(0, 7) : 'dev');

function useHealth(s: ServiceDef) {
  return useQuery({
    queryKey: [...KEY, s.key],
    queryFn: () => api<SystemHealth>(`${s.prefix}/admin/system/health`),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: false,
    // Service lỗi đã hiện đỏ trên trang, không cần câu báo chung của web
    meta: { silentError: true },
  });
}

export function SystemHealthPage() {
  const qc = useQueryClient();
  const results = [
    useHealth(SERVICES[0]),
    useHealth(SERVICES[1]),
    useHealth(SERVICES[2]),
    useHealth(SERVICES[3]),
  ];
  const fetching = useIsFetching({ queryKey: KEY }) > 0;
  const levels = results.map((r) => assess(r.data, r.isError).level);
  const loaded = results.every((r) => !r.isPending);
  const up = results.filter((r) => r.isSuccess).length;
  const versions = new Set(
    results.flatMap((r) => (r.data && !r.isError ? [shortVersion(r.data.version)] : [])),
  );
  if (WEB_VERSION) versions.add(shortVersion(WEB_VERSION));
  const lastAt = Math.max(...results.map((r) => r.dataUpdatedAt || r.errorUpdatedAt || 0));

  return (
    <div>
      <PageHeader
        crumbs={[{ label: 'Hệ thống' }, { label: 'Sức khỏe hệ thống' }]}
        title="Sức khỏe hệ thống"
        description="Tình trạng 4 service, database, RabbitMQ và job hẹn giờ. Tự làm mới mỗi 5 giây khi trang đang mở."
        actions={
          <Button
            variant="outline"
            onClick={() => void qc.invalidateQueries({ queryKey: KEY })}
            disabled={fetching}
          >
            <IconRefresh className={cn('size-4', fetching && 'animate-spin')} />
            Làm mới
          </Button>
        }
      />

      <div
        className={cn(
          'mb-5 flex flex-col gap-2 rounded-2xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between md:px-5',
          !loaded
            ? 'bg-card'
            : levels.includes('down')
              ? 'border-red-200 bg-red-50 text-red-800'
              : levels.includes('warn')
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800',
        )}
      >
        <div className="flex items-center gap-2 font-semibold">
          {!loaded ? (
            <IconLoader2 className="size-4 animate-spin" />
          ) : levels.includes('down') ? (
            <IconCircleXFilled className="size-5" />
          ) : levels.includes('warn') ? (
            <IconAlertTriangle className="size-5" />
          ) : (
            <IconCircleCheckFilled className="size-5" />
          )}
          {!loaded
            ? 'Đang kiểm tra…'
            : `${up}/4 service trả lời` +
              (levels.includes('down')
                ? ', có phần đang hỏng.'
                : levels.includes('warn')
                  ? ', có điểm cần xem.'
                  : ', mọi thứ bình thường.')}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs opacity-80">
          <span>
            Web: <span className="font-mono">{shortVersion(WEB_VERSION)}</span>
          </span>
          {versions.size > 1 && <span>Đang chạy {versions.size} phiên bản khác nhau</span>}
          {lastAt > 0 && <span>Cập nhật {new Date(lastAt).toLocaleTimeString('vi-VN')}</span>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {SERVICES.map((s, i) => (
          <ServiceCard key={s.key} service={s} query={results[i]!} />
        ))}
      </div>
    </div>
  );
}

const LEVEL_TONE: Record<Level, { dot: string; badge: string; text: string }> = {
  ok: { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700', text: 'Bình thường' },
  warn: { dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-800', text: 'Cần xem' },
  down: { dot: 'bg-red-500', badge: 'bg-red-50 text-red-700', text: 'Hỏng' },
};

/** Các bản (pod) đã trả lời trong 1 phút qua: mỗi lần gọi có thể trúng một bản khác */
function useSeenInstances(h: SystemHealth | undefined): string[] {
  const seen = useRef(new Map<string, number>());
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    if (!h) return;
    const now = Date.now();
    seen.current.set(h.instance, now);
    for (const [name, at] of seen.current) {
      if (now - at > INSTANCE_FORGET_MS) seen.current.delete(name);
    }
    setList([...seen.current.keys()].sort());
  }, [h]);
  return list;
}

function ServiceCard({
  service,
  query,
}: {
  service: ServiceDef;
  query: ReturnType<typeof useHealth>;
}) {
  const [replay, setReplay] = useState<{ event: string; failed: number } | null>(null);
  const h = query.data;
  const { level, issues } = assess(h, query.isError);
  const tone = LEVEL_TONE[level];
  const instances = useSeenInstances(h);

  if (query.isPending) {
    return <Skeleton className="h-72 rounded-2xl" />;
  }

  const busyQueues =
    h?.rabbitmq.queues.filter(
      (q) => q.ready > 0 || q.retry > 0 || q.failed > 0 || q.consumers === 0,
    ) ?? [];

  return (
    <section className="min-w-0 rounded-2xl bg-card p-4 shadow-[0_1px_2px_rgba(15,26,61,0.04)] md:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold text-charcoal">
            <span className={cn('size-2.5 shrink-0 rounded-full', tone.dot)} />
            {service.label}
            <span className="truncate font-mono text-xs font-normal text-muted-foreground">
              {service.name}
            </span>
          </h2>
          {h && (
            <p className="mt-1 text-xs text-muted-foreground">
              Phiên bản <span className="font-mono">{shortVersion(h.version)}</span> · chạy được{' '}
              {duration(h.uptimeSeconds)} · RAM {h.memoryMb} MB
            </p>
          )}
        </div>
        <span className={cn('shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold', tone.badge)}>
          {tone.text}
        </span>
      </header>

      {issues.length > 0 && level !== 'ok' && (
        <ul
          className={cn(
            'mt-3 space-y-0.5 rounded-lg px-3 py-2 text-xs',
            level === 'down' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
          )}
        >
          {issues.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {query.isError && (
        <p className="mt-2 text-xs text-muted-foreground">
          {query.error.message}
          {h && ` Số liệu dưới đây là lần trả lời cuối lúc ${formatDateTime(h.checkedAt)}.`}
        </p>
      )}

      {h && (
        <div className={cn('mt-4 space-y-4 text-sm', query.isError && 'opacity-50')}>
          <Block title="Bản đang chạy">
            <div className="flex flex-wrap gap-1.5">
              {instances.map((name) => (
                <span
                  key={name}
                  className={cn(
                    'rounded-lg border px-2 py-0.5 font-mono text-xs',
                    name === h.instance ? 'border-navy/40 text-navy' : 'text-muted-foreground',
                  )}
                  title={name === h.instance ? 'Bản vừa trả lời' : 'Đã trả lời trong 1 phút qua'}
                >
                  {name}
                </span>
              ))}
            </div>
          </Block>

          <div className="grid gap-4 sm:grid-cols-2">
            <Block title="Database" icon={IconDatabase}>
              {h.database.ok ? (
                <span className="text-emerald-700">Trả lời sau {h.database.latencyMs} ms</span>
              ) : (
                <span className="text-red-700">{h.database.error}</span>
              )}
            </Block>
            <Block title="Outbox (tin chờ gửi lên RabbitMQ)" icon={IconSend}>
              {h.outbox == null ? (
                <span className="text-muted-foreground">Không đọc được.</span>
              ) : h.outbox.pending === 0 ? (
                <span className="text-emerald-700">Không có tin chờ</span>
              ) : (
                <span>
                  {h.outbox.pending} tin, cũ nhất{' '}
                  {h.outbox.oldestPendingAt && ago(h.outbox.oldestPendingAt, h.checkedAt)}
                </span>
              )}
            </Block>
          </div>

          <Block title="RabbitMQ (hàng đợi của sự kiện service này nhận)" icon={IconRepeat}>
            {!h.rabbitmq.connected || h.rabbitmq.error ? (
              <span className="text-red-700">{h.rabbitmq.error}</span>
            ) : h.rabbitmq.queues.length === 0 ? (
              <span className="text-muted-foreground">Service này không nhận sự kiện nào.</span>
            ) : busyQueues.length === 0 ? (
              <span className="text-emerald-700">
                {h.rabbitmq.queues.length} hàng đợi đều trống, mỗi hàng có bản đang nhận
              </span>
            ) : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[440px] text-xs">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="px-1 py-1 font-medium">Sự kiện</th>
                      <th className="px-1 py-1 text-right font-medium">Chờ xử lý</th>
                      <th className="px-1 py-1 text-right font-medium">Chờ thử lại</th>
                      <th className="px-1 py-1 text-right font-medium">Lỗi</th>
                      <th className="px-1 py-1 text-right font-medium">Bản nhận</th>
                      <th className="px-1 py-1" />
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {busyQueues.map((q) => (
                      <tr key={q.event} className="border-t">
                        <td className="px-1 py-1.5 font-mono">{q.event}</td>
                        <td className="px-1 py-1.5 text-right">{q.ready}</td>
                        <td className="px-1 py-1.5 text-right">{q.retry}</td>
                        <td
                          className={cn(
                            'px-1 py-1.5 text-right',
                            q.failed > 0 && 'font-semibold text-red-700',
                          )}
                        >
                          {q.failed}
                        </td>
                        <td
                          className={cn(
                            'px-1 py-1.5 text-right',
                            q.consumers === 0 && 'font-semibold text-amber-700',
                          )}
                        >
                          {q.consumers}
                        </td>
                        <td className="px-1 py-1.5 text-right">
                          {q.failed > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => setReplay({ event: q.event, failed: q.failed })}
                            >
                              Gửi lại
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Block>

          <Block title="Job hẹn giờ (pg-boss)" icon={IconClockHour4}>
            {h.jobs.items.length === 0 ? (
              <span className="text-muted-foreground">Service này không có job hẹn giờ.</span>
            ) : (
              <ul className="divide-y">
                {h.jobs.items.map((j) => (
                  <li
                    key={j.name}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-xs"
                  >
                    <span className="min-w-0">
                      <span className="font-mono text-ink">{j.name}</span>
                      {j.cron && (
                        <span className="ml-2 font-mono text-muted-foreground">{j.cron}</span>
                      )}
                    </span>
                    <span className="flex flex-wrap gap-x-3 text-muted-foreground">
                      {j.active > 0 && <span className="text-navy">đang chạy</span>}
                      {j.waiting > 0 && <span>{j.waiting} chờ</span>}
                      {j.failed24h > 0 && (
                        <span className="font-semibold text-red-700">
                          {j.failed24h} lỗi / 24 giờ
                        </span>
                      )}
                      <span>
                        {j.lastCompletedAt
                          ? `xong ${ago(j.lastCompletedAt, h.checkedAt)}`
                          : 'chưa chạy trong 7 ngày'}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>
      )}

      <ReplayDialog service={service} target={replay} onClose={() => setReplay(null)} />
    </section>
  );
}

function Block({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className="size-3.5" />}
        {title}
      </div>
      {children}
    </div>
  );
}

/** Đưa tin trong hàng lỗi về hàng chính để xử lý lại; bắt nhập lý do (ghi nhật ký thao tác) */
function ReplayDialog({
  service,
  target,
  onClose,
}: {
  service: ServiceDef;
  target: { event: string; failed: number } | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const close = () => {
    setReason('');
    onClose();
  };
  const send = useMutation({
    mutationFn: () =>
      api<{ replayed: number }>(`${service.prefix}/admin/system/failed-events/replay`, {
        method: 'POST',
        body: { reason: reason.trim(), event: target!.event },
      }),
    onSuccess: (r) => {
      toast.success(
        r.replayed > 0 ? `Đã gửi lại ${r.replayed} tin để xử lý.` : 'Hàng lỗi đã trống.',
      );
      void qc.invalidateQueries({ queryKey: [...KEY, service.key] });
      close();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog
      open={!!target}
      onOpenChange={(o) => {
        if (!o && !send.isPending) close();
      }}
    >
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-charcoal">Gửi lại tin lỗi</DialogTitle>
          <DialogDescription>
            {target?.failed} tin <span className="font-mono">{target?.event}</span> của{' '}
            {service.name} đã hết lượt thử. Chỉ gửi lại sau khi đã sửa nguyên nhân; service bỏ qua
            tin đã xử lý nên gửi lại không làm lặp. Thao tác được ghi nhật ký.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="replay-reason">Lý do (đã sửa gì)</Label>
          <Textarea
            id="replay-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="Ví dụ: đã bật lại GHN, xử lý lại các đơn bị lỗi tạo vận đơn"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={send.isPending}>
            Hủy
          </Button>
          <Button
            onClick={() => send.mutate()}
            disabled={reason.trim().length < 5 || send.isPending}
          >
            {send.isPending && <IconLoader2 className="size-4 animate-spin" />}
            Gửi lại
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
