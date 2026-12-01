import { Injectable } from '@nestjs/common';
import { AppError, EventBus, writeAudit, type AuthUser } from '@san/nest-common';
import { REVIEW_MODERATION_DECIDED } from '@san/shared';
import { MarketplaceClient } from '../clients/marketplace.client';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma';

type Action = 'REMOVE' | 'RESTORE';

/** Một lần gỡ/khôi phục đánh giá */
export interface ReviewDecisionRow {
  id: string;
  action: Action;
  reason: string;
  decidedBy: string;
  decidedByName: string;
  createdAt: Date;
}

/** Lịch sử xử lý của một đánh giá */
export interface ReviewDecisions {
  /** Đang bị gỡ hay không (theo quyết định mới nhất) */
  removed: boolean;
  /** Mới nhất trước */
  items: ReviewDecisionRow[];
}

const decisionOf = (reviewId: string): Prisma.ViolationWhereInput => ({
  targetType: 'REVIEW',
  targetId: reviewId,
});

const NEWEST: Prisma.ViolationOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'desc' }];

/**
 * Gỡ / khôi phục đánh giá (MOD-03). approval-service chỉ lưu quyết định (bảng violations); marketplace nhận
 * review_moderation.decided rồi tự ẩn/hiện đánh giá và tính lại sao. Admin là chủ shop được đánh giá hoặc là
 * người viết đánh giá thì không được xử lý.
 */
@Injectable()
export class ReviewModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventBus,
    private readonly marketplace: MarketplaceClient,
  ) {}

  async decisions(reviewId: string): Promise<ReviewDecisions> {
    const rows = await this.prisma.violation.findMany({
      where: decisionOf(reviewId),
      orderBy: NEWEST,
    });
    return {
      removed: rows[0]?.action === 'REMOVE',
      items: rows.map((v) => ({
        id: v.id,
        action: v.action as Action,
        reason: v.reason ?? '',
        decidedBy: v.decidedBy ?? '',
        decidedByName: v.decidedByName ?? '',
        createdAt: v.createdAt,
      })),
    };
  }

  async decide(
    admin: AuthUser,
    authorization: string,
    reviewId: string,
    action: Action,
    reason: string,
  ): Promise<ReviewDecisions> {
    const review = await this.marketplace.adminReview(authorization, reviewId);
    if (review.ownerId === admin.id || review.buyerId === admin.id) {
      throw new AppError(
        403,
        'SELF_MODERATION_FORBIDDEN',
        'Bạn không thể xử lý đánh giá của mình hoặc về shop của mình.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reviewId}))`;
      const last = await tx.violation.findFirst({ where: decisionOf(reviewId), orderBy: NEWEST });
      const removed = last?.action === 'REMOVE';
      if (action === 'REMOVE' && removed) {
        throw new AppError(409, 'ALREADY_REMOVED', 'Đánh giá này đã bị gỡ.');
      }
      if (action === 'RESTORE' && !removed) {
        throw new AppError(409, 'NOT_REMOVED', 'Đánh giá này không bị gỡ.');
      }
      // Thời điểm quyết định luôn tăng dần theo từng đánh giá: marketplace dựa vào đây để bỏ sự kiện cũ tới sau
      const now = Date.now();
      const createdAt = new Date(last ? Math.max(now, last.createdAt.getTime() + 1) : now);
      const v = await tx.violation.create({
        data: {
          createdAt,
          targetType: 'REVIEW',
          targetId: reviewId,
          targetName: review.summary,
          targetImage: review.image && review.image.length <= 255 ? review.image : null,
          shopId: review.shopId,
          ownerId: review.ownerId,
          action,
          reason,
          decidedBy: admin.id,
          decidedByName: admin.name,
        },
      });
      await writeAudit(tx, {
        actor: admin,
        action: action === 'REMOVE' ? 'REMOVE_REVIEW' : 'RESTORE_REVIEW',
        targetType: 'REVIEW',
        targetId: reviewId,
        reason,
        before: { removed },
        after: { removed: action === 'REMOVE' },
      });
      await this.events.publish(tx, REVIEW_MODERATION_DECIDED, {
        reviewId,
        productId: review.productId,
        shopId: review.shopId,
        action,
        reason,
        decidedBy: { userId: admin.id, name: admin.name },
        decidedAt: v.createdAt.toISOString(),
      });
    });
    return this.decisions(reviewId);
  }
}
