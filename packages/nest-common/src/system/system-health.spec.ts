import { INestApplication, Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createPrivateKey } from 'node:crypto';
import request from 'supertest';
import { AuthUser, generateDevPrivateKey, signAccessToken } from '../auth/jwt';
import { EventBus } from '../events/event-bus';
import { JobService } from '../jobs/job.service';
import { SanCommonModule } from '../san-common.module';
import { setupApp } from '../setup-app';
import { SystemHealthService } from './system-health.service';

/** Database giả: trả lời theo câu SQL; `down` = database chết */
const state = {
  down: false,
  slow: false,
  audits: [] as unknown[],
  pending: 3,
  oldest: new Date('2026-12-04T01:00:00Z'),
};

@Injectable()
class FakePrisma {
  async $queryRawUnsafe(sql: string) {
    if (state.down)
      throw new Error("Invalid invocation\nCan't reach database server at `pg-rw:5432`");
    if (state.slow) return new Promise(() => undefined);
    if (sql === 'SELECT 1') return [{ '?column?': 1 }];
    if (sql.includes('outbox_events')) return [{ pending: state.pending, oldest: state.oldest }];
    if (sql.includes('pgboss.job')) {
      return [
        {
          name: 'orders-expire',
          last_completed: new Date('2026-12-04T01:02:00Z'),
          failed: 1,
          waiting: 0,
          active: 1,
        },
      ];
    }
    throw new Error(`SQL lạ: ${sql}`);
  }
  async $transaction<R>(fn: (tx: unknown) => Promise<R>): Promise<R> {
    return fn({
      auditLog: { create: async ({ data }: { data: unknown }) => state.audits.push(data) },
    });
  }
}

/**
 * Kênh RabbitMQ giả: hàng .dlq của order.placed có 2 tin. `poison`: tin đưa về hàng chính bị lỗi ngay và
 * quay lại .dlq (như tin không đọc được).
 */
function fakeConnection(poison = false) {
  const dlq: Array<{ content: Buffer; properties: { messageId: string; contentType: string } }> = [
    {
      content: Buffer.from('{"a":1}'),
      properties: { messageId: 'e-1', contentType: 'application/json' },
    },
    {
      content: Buffer.from('{"a":2}'),
      properties: { messageId: 'e-2', contentType: 'application/json' },
    },
  ];
  const sent: Array<[string, string]> = [];
  const channel = {
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
    checkQueue: jest.fn(async (q: string) => ({
      queue: q,
      messageCount: q.endsWith('.dlq') ? dlq.length : q.endsWith('.retry') ? 1 : 4,
      consumerCount: q.endsWith('.dlq') || q.endsWith('.retry') ? 0 : 2,
    })),
    get: jest.fn(async (q: string) =>
      q === 'payment-service.order.placed.dlq' ? (dlq.shift() ?? false) : false,
    ),
    sendToQueue: jest.fn((q: string, content: Buffer) => {
      sent.push([q, content.toString()]);
      if (poison)
        dlq.push({ content, properties: { messageId: 'x', contentType: 'application/json' } });
    }),
    waitForConfirms: jest.fn().mockResolvedValue(undefined),
    ack: jest.fn(),
  };
  return {
    channel,
    sent,
    connection: { createChannel: async () => channel, createConfirmChannel: async () => channel },
  };
}

function connect(bus: EventBus, conn: ReturnType<typeof fakeConnection>) {
  const b = bus as unknown as {
    connection: unknown;
    channel: unknown;
    handlers: Map<string, unknown>;
  };
  b.connection = conn.connection;
  b.channel = conn.channel;
}

const PEM = generateDevPrivateKey();
const KEY = createPrivateKey(PEM);
const base: AuthUser = { id: 'a-1', email: 'admin@hk.vn', name: 'Quản trị', permissions: [] };
const sysAdmin = signAccessToken({ ...base, permissions: ['SYSTEM'] }, KEY);
const moderator = signAccessToken({ ...base, id: 'a-2', permissions: ['MODERATION'] }, KEY);

describe('Sức khỏe hệ thống (GET /admin/system/health)', () => {
  let app: INestApplication;
  let bus: EventBus;
  let jobs: JobService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        SanCommonModule.forRoot({
          service: 'payment-service',
          prisma: FakePrisma,
          jwtPrivateKey: PEM,
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app, { apiPrefix: 'api/test/v1', title: 'test', description: 'test' });
    await app.init();
    bus = app.get(EventBus);
    jobs = app.get(JobService);
    bus.subscribe('order.placed', async () => undefined);
    jobs.define('orders-expire', { cron: '* * * * *' }, async () => undefined);
    jobs.define('reconcile-daily', { cron: '0 3 * * *' }, async () => undefined);
  });

  /** Bỏ kết nối giả trước mỗi test và trước khi đóng app (kết nối giả không có close) */
  const disconnect = () => {
    const b = bus as unknown as { connection: unknown; channel: unknown };
    b.connection = undefined;
    b.channel = undefined;
  };

  afterAll(async () => {
    disconnect();
    await app.close();
  });

  beforeEach(() => {
    state.down = false;
    state.slow = false;
    state.audits = [];
    disconnect();
  });

  it('chỉ admin có quyền SYSTEM được xem', async () => {
    await http().get('/api/test/v1/admin/system/health').expect(401);
    await http()
      .get('/api/test/v1/admin/system/health')
      .set('Authorization', `Bearer ${moderator}`)
      .expect(403);
    await http()
      .get('/api/test/v1/admin/system/health')
      .set('Authorization', `Bearer ${sysAdmin}`)
      .expect(200);
  });

  it('báo đủ database, outbox, job; RabbitMQ chưa kết nối thì ghi rõ', async () => {
    const res = await http()
      .get('/api/test/v1/admin/system/health')
      .set('Authorization', `Bearer ${sysAdmin}`)
      .expect(200);
    expect(res.body).toMatchObject({
      service: 'payment-service',
      database: { ok: true, error: null },
      rabbitmq: { connected: false, queues: [] },
      outbox: { pending: 3, oldestPendingAt: '2026-12-04T01:00:00.000Z' },
      jobs: {
        error: null,
        items: [
          {
            name: 'orders-expire',
            cron: '* * * * *',
            lastCompletedAt: '2026-12-04T01:02:00.000Z',
            failed24h: 1,
            active: 1,
          },
          // job chưa chạy lần nào: vẫn hiện, số liệu rỗng
          { name: 'reconcile-daily', cron: '0 3 * * *', lastCompletedAt: null, failed24h: 0 },
        ],
      },
    });
    expect(typeof res.body.instance).toBe('string');
    expect(res.body.rabbitmq.error).toContain('Chưa kết nối RabbitMQ');
  });

  it('database chết: vẫn trả lời 200, báo lỗi database, bỏ outbox, job còn tên', async () => {
    state.down = true;
    const res = await http()
      .get('/api/test/v1/admin/system/health')
      .set('Authorization', `Bearer ${sysAdmin}`)
      .expect(200);
    expect(res.body.database).toEqual({
      ok: false,
      latencyMs: null,
      error: "Can't reach database server at `pg-rw:5432`",
    });
    expect(res.body.outbox).toBeNull();
    expect(res.body.jobs.items.map((j: { name: string }) => j.name)).toEqual([
      'orders-expire',
      'reconcile-daily',
    ]);
  });

  it('database treo: hết 3 giây thì báo lỗi, không treo theo', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    state.slow = true;
    const health = app.get(SystemHealthService);
    const p = health.check();
    await jest.advanceTimersByTimeAsync(3100);
    const res = await p;
    jest.useRealTimers();
    expect(res.database.ok).toBe(false);
    expect(res.database.error).toContain('không trả lời sau 3 giây');
  });

  it('RabbitMQ đã kết nối: đếm tin chờ, chờ thử lại, hàng lỗi của từng loại sự kiện', async () => {
    connect(bus, fakeConnection());
    const res = await http()
      .get('/api/test/v1/admin/system/health')
      .set('Authorization', `Bearer ${sysAdmin}`)
      .expect(200);
    expect(res.body.rabbitmq).toEqual({
      connected: true,
      error: null,
      queues: [{ event: 'order.placed', ready: 4, consumers: 2, retry: 1, failed: 2 }],
    });
  });

  describe('gửi lại tin hàng lỗi (POST /admin/system/failed-events/replay)', () => {
    it('chưa kết nối RabbitMQ thì 503, không ghi nhật ký', async () => {
      const res = await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${sysAdmin}`)
        .send({ reason: 'Đã sửa lỗi, xử lý lại' })
        .expect(503);
      expect(res.body.code).toBe('RABBITMQ_UNAVAILABLE');
      expect(state.audits).toHaveLength(0);
    });

    it('thiếu lý do thì 400; không có quyền SYSTEM thì 403', async () => {
      connect(bus, fakeConnection());
      await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${sysAdmin}`)
        .send({ reason: 'ok' })
        .expect(400);
      await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${moderator}`)
        .send({ reason: 'Đã sửa lỗi, xử lý lại' })
        .expect(403);
    });

    it('đưa tin về hàng chính (bỏ đếm số lần thử), xác nhận rồi mới xóa khỏi hàng lỗi, ghi nhật ký', async () => {
      const conn = fakeConnection();
      connect(bus, conn);
      const res = await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${sysAdmin}`)
        .send({ reason: 'Đã sửa lỗi, xử lý lại', event: 'order.placed' })
        .expect(200);
      expect(res.body).toEqual({ replayed: 2 });
      expect(conn.sent).toEqual([
        ['payment-service.order.placed', '{"a":1}'],
        ['payment-service.order.placed', '{"a":2}'],
      ]);
      expect(conn.channel.sendToQueue).toHaveBeenCalledWith(
        'payment-service.order.placed',
        expect.any(Buffer),
        { persistent: true, contentType: 'application/json', messageId: 'e-1' },
      );
      expect(conn.channel.waitForConfirms).toHaveBeenCalledTimes(2);
      expect(conn.channel.ack).toHaveBeenCalledTimes(2);
      expect(state.audits).toEqual([
        expect.objectContaining({
          actorId: 'a-1',
          action: 'REPLAY_FAILED_EVENTS',
          targetType: 'QUEUE',
          targetId: 'order.placed',
          reason: 'Đã sửa lỗi, xử lý lại',
          after: { replayed: 2 },
        }),
      ]);
    });

    it('tin vẫn lỗi và quay lại hàng lỗi ngay: chỉ chuyển số tin có lúc bắt đầu, không chạy vòng', async () => {
      const conn = fakeConnection(true);
      connect(bus, conn);
      const res = await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${sysAdmin}`)
        .send({ reason: 'Đã sửa lỗi, xử lý lại', event: 'order.placed' })
        .expect(200);
      expect(res.body).toEqual({ replayed: 2 });
      expect(conn.sent).toHaveLength(2);
    });

    it('hàng lỗi trống: gửi lại 0 tin, vẫn ghi nhật ký', async () => {
      const conn = fakeConnection();
      connect(bus, conn);
      const res = await http()
        .post('/api/test/v1/admin/system/failed-events/replay')
        .set('Authorization', `Bearer ${sysAdmin}`)
        .send({ reason: 'Kiểm tra định kỳ', event: 'shop_order.cancelled' })
        .expect(200);
      expect(res.body).toEqual({ replayed: 0 });
      expect(conn.sent).toEqual([]);
      expect(state.audits).toHaveLength(1);
    });
  });
});
