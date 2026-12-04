import { declareQuorumQueue, type ChannelFactory } from './quorum-queue';

/**
 * RabbitMQ giả: `existing` là các hàng đợi đã có, kèm kiểu và số tin. Khai báo khác kiểu thì ném lỗi 406 như thật.
 */
function fakeRabbit(existing: Record<string, { type: 'classic' | 'quorum'; messages: number }>) {
  const calls: string[] = [];
  const connection: ChannelFactory = {
    createChannel: async () => ({
      on: () => undefined,
      close: async () => undefined,
      assertQueue: async (name, opts) => {
        const type = (opts?.arguments?.['x-queue-type'] as 'quorum' | undefined) ?? 'classic';
        calls.push(`assert ${name} ${type}`);
        const q = existing[name];
        if (q && q.type !== type) {
          throw Object.assign(new Error('PRECONDITION_FAILED - inequivalent arg x-queue-type'), {
            code: 406,
          });
        }
        existing[name] ??= { type, messages: 0 };
        return {};
      },
      checkQueue: async (name) => ({ messageCount: existing[name]?.messages ?? 0 }),
      deleteQueue: async (name) => {
        calls.push(`delete ${name}`);
        delete existing[name];
        return {};
      },
    }),
  };
  const log = { log: jest.fn(), error: jest.fn() };
  return { connection, calls, existing, log };
}

describe('declareQuorumQueue (tài liệu 25)', () => {
  it('hàng mới: tạo kiểu quorum, bền', async () => {
    const r = fakeRabbit({});
    expect(await declareQuorumQueue(r.connection, 'payment-service.order.placed', {}, r.log)).toBe(
      'quorum',
    );
    expect(r.existing['payment-service.order.placed']!.type).toBe('quorum');
    expect(r.calls).toEqual(['assert payment-service.order.placed quorum']);
  });

  it('giữ tham số riêng của hàng (hàng chờ thử lại trả tin về hàng chính)', async () => {
    const r = fakeRabbit({});
    const seen: unknown[] = [];
    const conn: ChannelFactory = {
      createChannel: async () => {
        const ch = await r.connection.createChannel();
        return {
          ...ch,
          assertQueue: async (name, opts) => {
            seen.push(opts);
            return ch.assertQueue(name, opts);
          },
        };
      },
    };
    await declareQuorumQueue(
      conn,
      'a.b.retry',
      { deadLetterExchange: '', deadLetterRoutingKey: 'a.b' },
      r.log,
    );
    expect(seen[0]).toEqual({
      durable: true,
      deadLetterExchange: '',
      deadLetterRoutingKey: 'a.b',
      arguments: { 'x-queue-type': 'quorum' },
    });
  });

  it('hàng cũ kiểu cổ điển còn trống (máy dev, cụm cũ): xóa và tạo lại kiểu quorum', async () => {
    const r = fakeRabbit({ 'user-service.shop.approved': { type: 'classic', messages: 0 } });
    expect(await declareQuorumQueue(r.connection, 'user-service.shop.approved', {}, r.log)).toBe(
      'quorum',
    );
    expect(r.existing['user-service.shop.approved']!.type).toBe('quorum');
    expect(r.calls).toEqual([
      'assert user-service.shop.approved quorum',
      'delete user-service.shop.approved',
      'assert user-service.shop.approved quorum',
    ]);
    expect(r.log.log).toHaveBeenCalledWith(expect.stringContaining('sang kiểu quorum'));
  });

  it('hàng cũ còn tin: KHÔNG xóa, giữ kiểu cũ và báo lỗi để người xử lý', async () => {
    const r = fakeRabbit({ 'x.order.placed.dlq': { type: 'classic', messages: 3 } });
    expect(await declareQuorumQueue(r.connection, 'x.order.placed.dlq', {}, r.log)).toBe('classic');
    expect(r.existing['x.order.placed.dlq']).toEqual({ type: 'classic', messages: 3 });
    expect(r.calls).not.toContain('delete x.order.placed.dlq');
    expect(r.log.error).toHaveBeenCalledWith(expect.stringContaining('còn 3 tin'));
  });

  it('lỗi khác (mất kết nối...) thì ném ra để EventBus kết nối lại sau', async () => {
    const conn: ChannelFactory = {
      createChannel: async () => ({
        on: () => undefined,
        close: async () => undefined,
        assertQueue: async () => {
          throw Object.assign(new Error('Connection closed'), { code: 320 });
        },
        checkQueue: async () => ({ messageCount: 0 }),
        deleteQueue: async () => ({}),
      }),
    };
    await expect(
      declareQuorumQueue(conn, 'q', {}, { log: jest.fn(), error: jest.fn() }),
    ).rejects.toThrow('Connection closed');
  });
});
