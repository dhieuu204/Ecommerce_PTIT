import { Injectable, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '@san/nest-common';
import { USER_PROFILE_UPDATED, type UserProfileUpdatedPayload } from '@san/shared';
import type { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma';

type Db = Prisma.TransactionClient | PrismaService;

/** Tên và ảnh hiện tại của một người dùng */
export interface BuyerFace {
  name: string;
  avatarUrl: string | null;
}

/**
 * Tên và ảnh hiện tại của nhiều người một lần (đánh giá, chat). Người chưa từng đổi tên/ảnh thì không có
 * trong kết quả: nơi gọi dùng tên đã chụp lúc đặt hàng và không có ảnh.
 */
export async function buyerFaces(db: Db, userIds: string[]): Promise<Map<string, BuyerFace>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.buyerProfile.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, name: true, avatarUrl: true },
  });
  return new Map(rows.map((r) => [r.userId, { name: r.name, avatarUrl: r.avatarUrl }]));
}

/**
 * Nhận `user.profile_updated` từ user-service (ACC-06) và giữ bản sao trong `buyer_profiles`. Sự kiện có thể
 * tới sai thứ tự (hàng thử lại): chỉ ghi khi `version` lớn hơn bản đang giữ, nên bản cũ tới sau bị bỏ.
 */
@Injectable()
export class BuyerProfileEvents implements OnModuleInit {
  constructor(private readonly events: EventBus) {}

  onModuleInit(): void {
    this.events.subscribe(USER_PROFILE_UPDATED, (p, tx: Prisma.TransactionClient) =>
      this.apply(p, tx),
    );
  }

  async apply(p: UserProfileUpdatedPayload, tx: Prisma.TransactionClient): Promise<void> {
    const name = p.fullName.slice(0, 100);
    await tx.$executeRaw`
      INSERT INTO buyer_profiles (user_id, name, avatar_url, version, updated_at)
      VALUES (${p.userId}::uuid, ${name}, ${p.avatarUrl}, ${BigInt(p.version)}, now())
      ON CONFLICT (user_id) DO UPDATE
        SET name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, version = EXCLUDED.version,
            updated_at = now()
        WHERE buyer_profiles.version < EXCLUDED.version`;
  }
}
