import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '@san/nest-common';
import { REVIEW_MODERATION_DECIDED, type ReviewModerationDecidedPayload } from '@san/shared';
import { NotificationsService } from '../notifications/notifications.service';
import type { Prisma } from '../../generated/prisma';
import { addRating } from './rating';

type Tx = Prisma.TransactionClient;

/**
 * Nhận quyết định gỡ/khôi phục đánh giá từ approval-service (MOD-03). Sự kiện có thể tới sai thứ tự: chỉ áp
 * quyết định mới hơn quyết định đã áp (reviews.moderated_at). Gỡ: không hiện, trừ sao của sản phẩm và shop;
 * khôi phục: cộng lại. Báo người viết.
 */
@Injectable()
export class ReviewModerationEvents implements OnModuleInit {
  private readonly logger = new Logger(ReviewModerationEvents.name);

  constructor(
    private readonly events: EventBus,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(REVIEW_MODERATION_DECIDED, (p, tx: Tx) => this.apply(p, tx));
  }

  async apply(p: ReviewModerationDecidedPayload, tx: Tx): Promise<void> {
    const decidedAt = new Date(p.decidedAt);
    // Khóa dòng: người viết đang sửa sao cùng lúc thì chờ, sao cộng/trừ luôn đúng số sao hiện tại
    const [row] = await tx.$queryRaw<
      Array<{ removed: boolean; rating: number; moderated_at: Date | null }>
    >`SELECT removed, rating, moderated_at FROM reviews WHERE id = ${p.reviewId}::uuid FOR UPDATE`;
    if (!row || (row.moderated_at && row.moderated_at >= decidedAt)) {
      this.logger.log(
        `Bỏ qua quyết định ${p.action} đánh giá ${p.reviewId}: không có hoặc đã áp quyết định mới hơn.`,
      );
      return;
    }
    const removed = p.action === 'REMOVE';
    const review = await tx.review.update({
      where: { id: p.reviewId },
      data: { removed, removedReason: removed ? p.reason : null, moderatedAt: decidedAt },
      include: { product: { select: { name: true } } },
    });
    if (removed === row.removed) return;
    const sign = removed ? -1 : 1;
    await addRating(tx, review.productId, review.shopId, sign, sign * row.rating);
    await this.notifications.notify(tx, {
      userId: review.buyerId,
      type: removed ? 'REVIEW_REMOVED' : 'REVIEW_RESTORED',
      title: removed ? 'Đánh giá của bạn bị gỡ' : 'Đánh giá của bạn được hiện lại',
      content: removed
        ? `Đánh giá "${review.product.name}" đã bị gỡ. Lý do: ${p.reason}`
        : `Đánh giá "${review.product.name}" đã được hiện lại.`,
      link: '/tai-khoan/danh-gia?tab=da-danh-gia',
    });
  }
}
