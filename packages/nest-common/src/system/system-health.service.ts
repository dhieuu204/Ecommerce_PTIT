import { Inject, Injectable } from '@nestjs/common';
import type { ServiceName } from '@san/shared';
import { hostname } from 'node:os';
import type { RawQueryDb } from '../db/db-types';
import { EventBus, type QueueStatus } from '../events/event-bus';
import { JobService } from '../jobs/job.service';
import { SAN_OPTIONS, SAN_PRISMA, type SanCommonOptions } from '../options';

/** Mỗi phần kiểm tối đa bấy nhiêu, quá thì báo lỗi phần đó (trang vẫn trả lời) */
const CHECK_TIMEOUT_MS = 3000;
const STARTED_AT = new Date();

export interface JobStatus {
  name: string;
  /** Lịch chạy (cron, giờ Việt Nam); null = chỉ chạy khi được gọi */
  cron: string | null;
  /** Lần chạy xong gần nhất trong 7 ngày */
  lastCompletedAt: Date | null;
  /** Số lần lỗi hẳn (hết lượt thử) trong 24 giờ */
  failed24h: number;
  /** Đang chờ chạy (kể cả chờ thử lại) */
  waiting: number;
  /** Đang chạy */
  active: number;
}

/** Tình trạng một bản service (GET /admin/system/health) */
export interface SystemHealth {
  service: ServiceName;
  /** Tên bản đã trả lời (tên pod khi chạy trên Kubernetes) */
  instance: string;
  /** Mã commit của image (biến APP_VERSION), null khi chạy dev */
  version: string | null;
  startedAt: Date;
  uptimeSeconds: number;
  /** Bộ nhớ tiến trình đang chiếm (RSS), MB */
  memoryMb: number;
  checkedAt: Date;
  database: { ok: boolean; latencyMs: number | null; error: string | null };
  rabbitmq: { connected: boolean; queues: QueueStatus[]; error: string | null };
  /** null khi database lỗi */
  outbox: { pending: number; oldestPendingAt: Date | null } | null;
  jobs: { running: boolean; items: JobStatus[]; error: string | null };
}

function withTimeout<T>(p: PromiseLike<T>, what: string): Promise<T> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${what} không trả lời sau ${CHECK_TIMEOUT_MS / 1000} giây.`)),
        CHECK_TIMEOUT_MS,
      ).unref(),
    ),
  ]);
}

const message = (e: unknown) =>
  (e as Error).message.split('\n').filter(Boolean).at(-1) ?? 'Lỗi không rõ.';

/**
 * Tình trạng của chính bản service này: database, RabbitMQ (hàng đợi của các sự kiện nó nhận), outbox,
 * job hẹn giờ pg-boss. Từng phần lỗi thì ghi lỗi phần đó, không làm hỏng cả câu trả lời.
 */
@Injectable()
export class SystemHealthService {
  constructor(
    @Inject(SAN_OPTIONS) private readonly options: SanCommonOptions,
    @Inject(SAN_PRISMA) private readonly db: RawQueryDb,
    private readonly events: EventBus,
    private readonly jobs: JobService,
  ) {}

  async check(): Promise<SystemHealth> {
    const [database, rabbitmq] = await Promise.all([this.database(), this.rabbitmq()]);
    const [outbox, jobs] = database.ok
      ? await Promise.all([this.outbox(), this.jobStatus()])
      : [
          null,
          { running: this.jobs.running, items: this.jobsWithoutData(), error: 'Database lỗi.' },
        ];
    const now = new Date();
    return {
      service: this.options.service,
      instance: hostname(),
      version: process.env.APP_VERSION || null,
      startedAt: STARTED_AT,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage.rss() / 1024 / 1024),
      checkedAt: now,
      database,
      rabbitmq,
      outbox,
      jobs,
    };
  }

  private async database(): Promise<SystemHealth['database']> {
    const t0 = performance.now();
    try {
      await withTimeout(this.db.$queryRawUnsafe('SELECT 1'), 'Database');
      return { ok: true, latencyMs: Math.round(performance.now() - t0), error: null };
    } catch (e) {
      return { ok: false, latencyMs: null, error: message(e) };
    }
  }

  private async rabbitmq(): Promise<SystemHealth['rabbitmq']> {
    if (!this.events.connected) {
      return {
        connected: false,
        queues: [],
        error: 'Chưa kết nối RabbitMQ, đang thử lại mỗi 5 giây.',
      };
    }
    try {
      return {
        connected: true,
        queues: await withTimeout(this.events.queueStatus(), 'RabbitMQ'),
        error: null,
      };
    } catch (e) {
      return { connected: true, queues: [], error: message(e) };
    }
  }

  private async outbox(): Promise<SystemHealth['outbox']> {
    try {
      const [row] = await withTimeout(
        this.db.$queryRawUnsafe<Array<{ pending: number; oldest: Date | null }>>(
          'SELECT count(*)::int AS pending, min(created_at) AS oldest FROM outbox_events WHERE sent_at IS NULL',
        ),
        'Bảng outbox',
      );
      return { pending: row?.pending ?? 0, oldestPendingAt: row?.oldest ?? null };
    } catch {
      return null;
    }
  }

  private jobsWithoutData(): JobStatus[] {
    return this.jobs
      .definitions()
      .map((d) => ({ ...d, lastCompletedAt: null, failed24h: 0, waiting: 0, active: 0 }));
  }

  /** Đọc bảng của pg-boss (schema pgboss): job còn trong bảng chính và job đã lưu trữ trong 7 ngày */
  private async jobStatus(): Promise<SystemHealth['jobs']> {
    const defs = this.jobs.definitions();
    if (defs.length === 0) return { running: this.jobs.running, items: [], error: null };
    try {
      const rows = await withTimeout(
        this.db.$queryRawUnsafe<
          Array<{
            name: string;
            last_completed: Date | null;
            failed: number;
            waiting: number;
            active: number;
          }>
        >(
          `SELECT name,
             max(completed_on) FILTER (WHERE state = 'completed') AS last_completed,
             count(*) FILTER (WHERE state = 'failed' AND completed_on > now() - interval '24 hours')::int AS failed,
             count(*) FILTER (WHERE state IN ('created', 'retry'))::int AS waiting,
             count(*) FILTER (WHERE state = 'active')::int AS active
           FROM (
             SELECT name, state::text AS state, completed_on FROM pgboss.job WHERE name = ANY($1::text[])
             UNION ALL
             SELECT name, state::text, completed_on FROM pgboss.archive
             WHERE name = ANY($1::text[]) AND completed_on > now() - interval '7 days'
           ) j
           GROUP BY name`,
          defs.map((d) => d.name),
        ),
        'Bảng job',
      );
      const byName = new Map(rows.map((r) => [r.name, r]));
      return {
        running: this.jobs.running,
        items: defs.map((d) => {
          const r = byName.get(d.name);
          return {
            ...d,
            lastCompletedAt: r?.last_completed ?? null,
            failed24h: r?.failed ?? 0,
            waiting: r?.waiting ?? 0,
            active: r?.active ?? 0,
          };
        }),
        error: null,
      };
    } catch (e) {
      return { running: this.jobs.running, items: this.jobsWithoutData(), error: message(e) };
    }
  }
}
