import {
  Inject,
  Injectable,
  Logger,
  BeforeApplicationShutdown,
  OnApplicationBootstrap,
} from '@nestjs/common';
import {
  ADMIN_ALERT_CREATED,
  EVENTS_EXCHANGE,
  EVENT_VERSIONS,
  NOTIFICATION_CREATED,
  type EventPayloads,
  type EventType,
  type SanEvent,
  type ServiceName,
} from '@san/shared';
import amqp, { type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { currentCorrelationId, runWithCorrelationId } from '../context/request-context';
import type {
  InboxDb,
  JsonObject,
  OutboxDb,
  OutboxRelayDb,
  TransactionRunner,
} from '../db/db-types';
import { SAN_OPTIONS, SAN_PRISMA, type SanCommonOptions } from '../options';
import { declareQuorumQueue } from './quorum-queue';

/** Xử lý một sự kiện nhận được. `tx` là giao dịch Prisma: ghi dữ liệu bằng tx để đi cùng bản ghi inbox. */
export type EventHandler<T extends EventType, Tx> = (
  payload: EventPayloads[T],
  tx: Tx,
  event: SanEvent<T>,
) => Promise<void>;

/** Thử lại sau 10 giây, 1 phút, 5 phút; vẫn lỗi thì chuyển vào hàng đợi lỗi (.dlq). */
const RETRY_DELAYS_MS = [10_000, 60_000, 300_000];
const RETRY_HEADER = 'x-san-retry';
/** Gửi lại tối đa bấy nhiêu tin hàng lỗi mỗi lần bấm */
const MAX_REPLAY = 1000;

/** Số tin trong 3 hàng của một loại sự kiện service nhận */
export interface QueueStatus {
  event: string;
  /** Chờ xử lý */
  ready: number;
  /** Số bản service đang nhận hàng này */
  consumers: number;
  /** Lỗi, đang chờ thử lại (10 giây, 1 phút, 5 phút) */
  retry: number;
  /** Thử 3 lần vẫn lỗi, nằm ở hàng lỗi .dlq chờ người xử lý */
  failed: number;
}

type BusDb = OutboxRelayDb & TransactionRunner<InboxDb & OutboxDb>;

/**
 * Tin của các loại này rơi vào .dlq thì không báo admin (tài liệu 26): báo bằng chính đường đang hỏng (gửi thư)
 * sẽ thành vòng lặp.
 */
const NO_DEAD_LETTER_ALERT = new Set<string>([ADMIN_ALERT_CREATED, NOTIFICATION_CREATED]);

/**
 * Gửi và nhận sự kiện giữa các service qua RabbitMQ (docs/api/events.md).
 *
 * Gửi: `await events.publish(tx, SHOP_APPLICATION_SUBMITTED, payload)` trong cùng giao dịch với dữ liệu.
 * Sự kiện được ghi vào bảng outbox_events; mỗi giây có một vòng lặp đẩy các dòng chưa gửi lên RabbitMQ.
 *
 * Nhận: `events.subscribe(SHOP_APPLICATION_DECIDED, async (payload, tx) => { ... })` trong onModuleInit.
 * Mỗi sự kiện được xử lý đúng một lần nhờ bảng inbox_events.
 */
@Injectable()
export class EventBus implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('Sự kiện');
  private readonly handlers = new Map<string, EventHandler<EventType, unknown>>();
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  private relayTimer?: NodeJS.Timeout;
  private relayRunning = false;
  private stopped = false;

  constructor(
    @Inject(SAN_OPTIONS) private readonly options: SanCommonOptions,
    @Inject(SAN_PRISMA) private readonly db: BusDb,
  ) {}

  private get service(): ServiceName {
    return this.options.service;
  }

  /** Ghi sự kiện vào outbox trong giao dịch `tx`. Sự kiện chỉ được gửi nếu giao dịch thành công. */
  async publish<T extends EventType>(
    tx: OutboxDb,
    type: T,
    payload: EventPayloads[T],
  ): Promise<void> {
    const event: SanEvent<T> = {
      eventId: randomUUID(),
      type,
      version: EVENT_VERSIONS[type] ?? 1,
      occurredAt: new Date().toISOString(),
      producer: this.service,
      correlationId: currentCorrelationId(),
      payload,
    };
    await tx.outboxEvent.create({
      data: { id: event.eventId, type, payload: event as unknown as JsonObject },
    });
  }

  /** Đăng ký xử lý một loại sự kiện. Gọi trong onModuleInit của module nhận sự kiện. */
  subscribe<T extends EventType, Tx = unknown>(type: T, handler: EventHandler<T, Tx>): void {
    if (this.handlers.has(type)) throw new Error(`Đã có handler cho sự kiện ${type}`);
    this.handlers.set(type, handler as unknown as EventHandler<EventType, unknown>);
  }

  onApplicationBootstrap(): void {
    if (!this.options.rabbitmqUrl) {
      this.logger.warn('Chưa đặt RABBITMQ_URL: không gửi/nhận sự kiện.');
      return;
    }
    void this.connect();
  }

  /** Ngừng nhận sự kiện trước khi đóng database; tin chưa xử lý xong RabbitMQ giao lại cho bản khác */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearInterval(this.relayTimer);
    await this.connection?.close().catch(() => undefined);
  }

  // ----- Kết nối RabbitMQ (tự kết nối lại sau 5 giây nếu mất) -----

  private async connect(): Promise<void> {
    try {
      const connection = await amqp.connect(this.options.rabbitmqUrl!);
      // App đã tắt trong lúc đang kết nối: đóng luôn, không để kết nối treo giữ tiến trình
      if (this.stopped) {
        await connection.close().catch(() => undefined);
        return;
      }
      const channel = await connection.createConfirmChannel();
      connection.on('error', (e: Error) => this.logger.error(`RabbitMQ lỗi: ${e.message}`));
      connection.on('close', () => this.reconnectLater());
      await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
      await channel.prefetch(10);
      for (const type of this.handlers.keys()) await this.setupQueue(connection, channel, type);
      this.connection = connection;
      this.channel = channel;
      this.relayTimer = setInterval(() => void this.relayOutbox(), 1000);
      this.logger.log(`Đã kết nối RabbitMQ, nhận ${this.handlers.size} loại sự kiện.`);
    } catch (e) {
      this.logger.warn(`Chưa kết nối được RabbitMQ (${(e as Error).message}), thử lại sau 5 giây.`);
      this.reconnectLater();
    }
  }

  private reconnectLater(): void {
    clearInterval(this.relayTimer);
    this.channel = undefined;
    this.connection = undefined;
    if (!this.stopped) setTimeout(() => void this.connect(), 5000);
  }

  /**
   * Hàng đợi `<service>.<sự kiện>`, kèm hàng chờ thử lại `.retry` và hàng lỗi `.dlq`, cả ba kiểu quorum
   * (tài liệu 25). Khai báo bằng kênh tạm (declareQuorumQueue); kênh chính chỉ gắn vào exchange và nhận tin.
   */
  private async setupQueue(
    connection: ChannelModel,
    channel: ConfirmChannel,
    type: string,
  ): Promise<void> {
    const queue = `${this.service}.${type}`;
    await declareQuorumQueue(connection, queue, {}, this.logger);
    await channel.bindQueue(queue, EVENTS_EXCHANGE, type);
    // Tin trong .retry hết hạn chờ thì tự quay về hàng đợi chính
    await declareQuorumQueue(
      connection,
      `${queue}.retry`,
      { deadLetterExchange: '', deadLetterRoutingKey: queue },
      this.logger,
    );
    await declareQuorumQueue(connection, `${queue}.dlq`, {}, this.logger);
    await channel.consume(queue, (msg) => {
      if (msg) return void this.handleMessage(channel, queue, msg);
      // RabbitMQ hủy việc nhận tin (hàng đợi bị xóa, nút chứa hàng chết...): kết nối lại để khai báo và nhận lại,
      // không im lặng ngừng nhận tin
      this.logger.warn(`RabbitMQ ngừng giao tin của ${queue}, kết nối lại.`);
      void connection.close().catch(() => undefined);
    });
  }

  // ----- Gửi: đẩy outbox lên RabbitMQ -----

  private async relayOutbox(): Promise<void> {
    const channel = this.channel;
    if (!channel || this.relayRunning) return;
    this.relayRunning = true;
    try {
      const rows = await this.db.outboxEvent.findMany({
        where: { sentAt: null },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      for (const row of rows) {
        const event = row.payload as SanEvent;
        channel.publish(EVENTS_EXCHANGE, event.type, Buffer.from(JSON.stringify(event)), {
          persistent: true,
          contentType: 'application/json',
          messageId: event.eventId,
        });
        await channel.waitForConfirms();
        await this.db.outboxEvent.update({ where: { id: row.id }, data: { sentAt: new Date() } });
      }
    } catch (e) {
      this.logger.error(`Gửi outbox lỗi: ${(e as Error).message}`);
    } finally {
      this.relayRunning = false;
    }
  }

  // ----- Tình trạng và gửi lại hàng lỗi (trang Sức khỏe hệ thống, tài liệu 22) -----

  /** Đang kết nối RabbitMQ (có kênh để gửi và nhận) */
  get connected(): boolean {
    return Boolean(this.channel);
  }

  /** Các loại sự kiện service này nhận */
  get subscribedTypes(): string[] {
    return [...this.handlers.keys()].sort();
  }

  /**
   * Số tin đang nằm trong 3 hàng của mỗi loại sự kiện service này nhận: chờ xử lý, chờ thử lại, hàng lỗi.
   * Dùng kênh riêng mở rồi đóng ngay, để lỗi (nếu có) không làm đứt kênh đang nhận tin.
   */
  async queueStatus(): Promise<QueueStatus[]> {
    const connection = this.connection;
    if (!connection) throw new Error('Chưa kết nối RabbitMQ.');
    const channel = await connection.createChannel();
    channel.on('error', () => undefined);
    try {
      const rows: QueueStatus[] = [];
      for (const type of this.subscribedTypes) {
        const queue = `${this.service}.${type}`;
        const [main, retry, failed] = await Promise.all(
          [queue, `${queue}.retry`, `${queue}.dlq`].map((q) => channel.checkQueue(q)),
        );
        rows.push({
          event: type,
          ready: main!.messageCount,
          consumers: main!.consumerCount,
          retry: retry!.messageCount,
          failed: failed!.messageCount,
        });
      }
      return rows;
    } finally {
      await channel.close().catch(() => undefined);
    }
  }

  /**
   * Đưa tin trong hàng lỗi (.dlq) về hàng chính để xử lý lại (sau khi đã sửa nguyên nhân). Bỏ đếm số lần thử
   * để tin được thử lại đủ 3 lần. An toàn khi bấm nhiều lần: inbox bỏ qua sự kiện đã xử lý xong.
   * `type` bỏ trống = mọi loại sự kiện. Mỗi lần tối đa MAX_REPLAY tin.
   * Chỉ chuyển số tin có trong hàng lỗi lúc bắt đầu: tin vẫn lỗi (nhất là tin không đọc được, quay lại .dlq
   * ngay) không bị chuyển vòng vòng tới hết giới hạn.
   */
  async replayFailed(type?: string): Promise<number> {
    const connection = this.connection;
    if (!connection) throw new Error('Chưa kết nối RabbitMQ.');
    const types = type ? this.subscribedTypes.filter((t) => t === type) : this.subscribedTypes;
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => undefined);
    let replayed = 0;
    try {
      for (const t of types) {
        const queue = `${this.service}.${t}`;
        const { messageCount } = await channel.checkQueue(`${queue}.dlq`);
        const limit = Math.min(MAX_REPLAY, replayed + messageCount);
        while (replayed < limit) {
          const msg = await channel.get(`${queue}.dlq`, { noAck: false });
          if (!msg) break;
          channel.sendToQueue(queue, msg.content, {
            persistent: true,
            contentType: msg.properties.contentType as string | undefined,
            messageId: msg.properties.messageId as string | undefined,
          });
          await channel.waitForConfirms();
          channel.ack(msg);
          replayed++;
        }
      }
      if (replayed > 0) this.logger.log(`Đã gửi lại ${replayed} tin từ hàng lỗi.`);
      return replayed;
    } finally {
      await channel.close().catch(() => undefined);
    }
  }

  // ----- Nhận: xử lý một lần nhờ inbox, lỗi thì thử lại -----

  private async handleMessage(channel: ConfirmChannel, queue: string, msg: ConsumeMessage) {
    let event: SanEvent;
    try {
      event = JSON.parse(msg.content.toString()) as SanEvent;
    } catch {
      this.logger.error(`Tin không đọc được ở ${queue}, chuyển vào .dlq`);
      channel.sendToQueue(`${queue}.dlq`, msg.content, { persistent: true });
      channel.ack(msg);
      await this.alertDeadLetter(queue, null, 'tin không đọc được (không phải JSON)');
      return;
    }
    const handler = this.handlers.get(event.type);
    try {
      await runWithCorrelationId(event.correlationId, () =>
        this.db.$transaction(async (tx) => {
          const { count } = await tx.inboxEvent.createMany({
            data: [{ id: event.eventId, type: event.type }],
            skipDuplicates: true,
          });
          if (count === 0) return; // đã xử lý rồi (RabbitMQ giao lại)
          await handler?.(event.payload, tx, event);
        }),
      );
      channel.ack(msg);
    } catch (e) {
      const retry = Number(msg.properties.headers?.[RETRY_HEADER] ?? 0);
      const delay = RETRY_DELAYS_MS[retry];
      if (delay !== undefined) {
        this.logger.warn(
          `Xử lý ${event.type} lỗi (${(e as Error).message}), thử lại lần ${retry + 1}`,
        );
        channel.sendToQueue(`${queue}.retry`, msg.content, {
          persistent: true,
          expiration: String(delay),
          headers: { [RETRY_HEADER]: retry + 1 },
        });
      } else {
        this.logger.error(`Xử lý ${event.type} lỗi sau ${retry} lần thử, chuyển vào ${queue}.dlq`);
        channel.sendToQueue(`${queue}.dlq`, msg.content, { persistent: true });
        if (!NO_DEAD_LETTER_ALERT.has(event.type)) {
          await this.alertDeadLetter(queue, event, (e as Error).message);
        }
      }
      channel.ack(msg);
    }
  }

  /**
   * Báo admin bộ quyền SYSTEM (tài liệu 26): một tin vừa vào hàng lỗi. Ghi outbox lỗi (ví dụ database đang hỏng,
   * chính là lý do tin lỗi) thì chỉ ghi log, không làm hỏng việc nhận tin.
   */
  private async alertDeadLetter(queue: string, event: SanEvent | null, error: string) {
    const what = event ? `Sự kiện ${event.type}` : 'Một tin';
    try {
      await this.db.$transaction((tx) =>
        this.publish(tx, ADMIN_ALERT_CREATED, {
          ref: event?.eventId ?? queue,
          permissions: ['SYSTEM'],
          title: `Sự kiện kẹt ở ${this.service}`,
          content: `${what} không xử lý được sau 3 lần thử, đang nằm ở hàng lỗi ${queue}.dlq. Lỗi: ${error.slice(0, 300)}. Sửa nguyên nhân rồi bấm "Gửi lại" ở trang Sức khỏe hệ thống.`,
          link: '/quan-tri/suc-khoe-he-thong',
        }),
      );
    } catch (err) {
      this.logger.error(`Không ghi được cảnh báo hàng lỗi ${queue}: ${(err as Error).message}`);
    }
  }
}
