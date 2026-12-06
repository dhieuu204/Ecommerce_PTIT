import { Injectable, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '@san/nest-common';
import { NOTIFICATION_CREATED, type NotificationCreatedPayload } from '@san/shared';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { Prisma } from '../../generated/prisma';
import type { NotificationView } from './dto/notifications.dto';
import { NotificationInbox } from './notification-inbox.service';

/**
 * Nhận lại `notification.created` của chính marketplace (thông báo đã lưu xong) rồi đẩy `notification:new`
 * kèm số chưa đọc của khu chứa thông báo tới phòng Socket.IO của người nhận (MSG-02, tài liệu 28).
 */
@Injectable()
export class NotificationPush implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly realtime: RealtimeGateway,
    private readonly inbox: NotificationInbox,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(NOTIFICATION_CREATED, (p, tx: Prisma.TransactionClient) =>
      this.push(p, tx),
    );
  }

  async push(p: NotificationCreatedPayload, tx: Prisma.TransactionClient): Promise<void> {
    // Khu không có trong sự kiện: đọc từ dòng đã lưu (đã bị xóa thì coi như khu mua hàng)
    const row = await tx.notification.findUnique({
      where: { id: p.notificationId },
      select: { area: true },
    });
    const area = row?.area ?? 'BUYER';
    const notification: NotificationView = {
      id: p.notificationId,
      type: p.type,
      area,
      title: p.title,
      content: p.content,
      link: p.link,
      read: false,
      readAt: null,
      createdAt: new Date(p.createdAt),
    };
    const unreadCount = await this.inbox.unreadCount(p.userId, area, tx);
    this.realtime.emitToUser(p.userId, 'notification:new', { notification, unreadCount });
  }
}
