import type { Options } from 'amqplib';

/** Phần kết nối RabbitMQ cần để khai báo hàng đợi (để test dùng bản giả) */
export interface ChannelFactory {
  createChannel(): Promise<{
    on(event: 'error', listener: (e: Error) => void): unknown;
    assertQueue(queue: string, options?: Options.AssertQueue): Promise<unknown>;
    checkQueue(queue: string): Promise<{ messageCount: number }>;
    deleteQueue(queue: string, options?: Options.DeleteQueue): Promise<unknown>;
    close(): Promise<void>;
  }>;
}

interface Log {
  log(message: string): void;
  error(message: string): void;
}

export type DeclaredKind = 'quorum' | 'classic';

/** Lỗi 406 PRECONDITION_FAILED: hàng đợi đã có nhưng khác kiểu hoặc khác tham số */
const isPreconditionFailed = (e: unknown) => (e as { code?: number } | null)?.code === 406;

/**
 * Khai báo hàng đợi bền kiểu quorum (tài liệu 25: RabbitMQ 3 nút, hàng đợi chép trên đa số nút nên mất 1 nút vẫn
 * nhận và giao tin). Mỗi lần khai báo dùng một kênh tạm: RabbitMQ đóng kênh khi khai báo lệch kiểu, không để
 * lỗi đó làm hỏng kênh chính.
 *
 * Hàng đợi cũ kiểu cổ điển (máy dev, cụm cũ) còn TRỐNG thì xóa và tạo lại kiểu quorum. Còn tin thì giữ nguyên,
 * báo lỗi để người xử lý: không bao giờ tự xóa tin. Hàng cổ điển vẫn nhận và giao tin bình thường.
 */
export async function declareQuorumQueue(
  connection: ChannelFactory,
  name: string,
  options: Options.AssertQueue,
  log: Log,
): Promise<DeclaredKind> {
  const opts: Options.AssertQueue = {
    ...options,
    durable: true,
    arguments: { ...options.arguments, 'x-queue-type': 'quorum' },
  };
  const first = await connection.createChannel();
  first.on('error', () => undefined);
  try {
    await first.assertQueue(name, opts);
    await first.close().catch(() => undefined);
    return 'quorum';
  } catch (e) {
    if (!isPreconditionFailed(e)) {
      await first.close().catch(() => undefined);
      throw e;
    }
    // RabbitMQ đã đóng kênh này
  }

  const second = await connection.createChannel();
  second.on('error', () => undefined);
  try {
    const { messageCount } = await second.checkQueue(name);
    if (messageCount > 0) {
      log.error(
        `Hàng đợi ${name} còn ${messageCount} tin nên giữ kiểu cũ (chưa đổi sang quorum). ` +
          'Xử lý hết tin rồi khởi động lại service để đổi.',
      );
      return 'classic';
    }
    // ifEmpty: có tin mới tới đúng lúc này thì RabbitMQ từ chối xóa, lần kết nối sau thử lại
    await second.deleteQueue(name, { ifEmpty: true });
    await second.assertQueue(name, opts);
    log.log(`Đã đổi hàng đợi ${name} sang kiểu quorum.`);
    return 'quorum';
  } finally {
    await second.close().catch(() => undefined);
  }
}
