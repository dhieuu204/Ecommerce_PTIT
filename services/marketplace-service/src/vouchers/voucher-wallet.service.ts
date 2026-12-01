import { Injectable } from '@nestjs/common';
import { AppError, skipTake, toPage } from '@san/nest-common';
import type { Page } from '@san/shared';
import { PrismaService } from '../prisma.service';
import { Prisma } from '../../generated/prisma';
import type { MyVouchersQuery, WalletTab } from './dto/wallet.dto';
import { toVoucherView, type VoucherView } from './vouchers.service';

/** Một voucher trong kho của người mua */
export interface WalletVoucher extends VoucherView {
  /** Shop phát hành; null = voucher sàn */
  shop: { id: string; name: string; logoUrl: string | null } | null;
  savedAt: Date;
  /** Số lượt mình đã dùng (đơn hủy đã trả lượt thì không tính) */
  usedByMe: number;
}

export interface WalletPage extends Page<WalletVoucher> {
  /** Số voucher ở mỗi tab */
  counts: Record<WalletTab, number>;
}

/**
 * Kho voucher của người mua (VCH-05). Checkout chỉ tự áp voucher đã lưu; nhập mã ở checkout thì tự lưu.
 * Tab tính từ voucher và lượt đã dùng, không lưu: đã dùng hết lượt của mình → USED; hết hạn hoặc hết lượt
 * chung → EXPIRED; còn lại (đang chạy, sắp diễn ra) → USABLE.
 */
@Injectable()
export class VoucherWalletService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, q: MyVouchersQuery): Promise<WalletPage> {
    const { skip, take } = skipTake(q);
    // Mỗi voucher đã lưu kèm số lượt mình đã dùng và tab của nó
    const wallet = Prisma.sql`
      WITH w AS (
        SELECT v.id, v.end_at, sv.created_at AS saved_at, u.n AS used_by_me,
          CASE WHEN u.n >= v.per_user_limit THEN 'USED'
               WHEN v.end_at <= now() OR v.used_count >= v.quantity THEN 'EXPIRED'
               ELSE 'USABLE' END AS tab
        FROM saved_vouchers sv
        JOIN vouchers v ON v.id = sv.voucher_id
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS n FROM voucher_usages vu
          WHERE vu.voucher_id = v.id AND vu.user_id = sv.user_id AND vu.returned_at IS NULL
        ) u
        WHERE sv.user_id = ${userId}::uuid
      )`;
    // Còn dùng được: sắp hết hạn trước; các tab khác: mới lưu trước
    const order =
      q.tab === 'USABLE'
        ? Prisma.sql`ORDER BY end_at ASC, id`
        : Prisma.sql`ORDER BY saved_at DESC, id`;
    const [rows, countRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string; used_by_me: number; saved_at: Date }>>`
        ${wallet} SELECT id, used_by_me, saved_at FROM w WHERE tab = ${q.tab} ${order}
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<Array<{ tab: WalletTab; n: number }>>`
        ${wallet} SELECT tab, count(*)::int AS n FROM w GROUP BY tab`,
    ]);
    const counts: Record<WalletTab, number> = { USABLE: 0, USED: 0, EXPIRED: 0 };
    for (const c of countRows) counts[c.tab] = c.n;

    const vouchers = await this.prisma.voucher.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: { shop: { select: { id: true, name: true, logoUrl: true } } },
    });
    const byId = new Map(vouchers.map((v) => [v.id, v]));
    const now = new Date();
    const items = rows.map((r): WalletVoucher => {
      const v = byId.get(r.id)!;
      return {
        ...toVoucherView(v, now),
        shop: v.shop ? { id: v.shop.id, name: v.shop.name ?? '', logoUrl: v.shop.logoUrl } : null,
        savedAt: r.saved_at,
        usedByMe: r.used_by_me,
      };
    });
    return { ...toPage(items, counts[q.tab], q), counts };
  }

  /** Mã các voucher đã lưu còn hạn (web đánh dấu "Đã lưu" ở trang chủ, trang shop, trang sản phẩm, giỏ) */
  async savedIds(userId: string): Promise<{ ids: string[] }> {
    const rows = await this.prisma.savedVoucher.findMany({
      where: { userId, voucher: { endAt: { gt: new Date() } } },
      select: { voucherId: true },
    });
    return { ids: rows.map((r) => r.voucherId) };
  }

  /** Lưu voucher theo mã. Đã lưu rồi thì trả lại như cũ (bấm 2 lần không lỗi) */
  async save(userId: string, code: string): Promise<WalletVoucher> {
    const v = await this.prisma.voucher.findUnique({
      where: { code },
      include: { shop: { select: { id: true, name: true, logoUrl: true } } },
    });
    if (!v) throw new AppError(404, 'VOUCHER_NOT_FOUND', 'Mã voucher không tồn tại.');
    const now = new Date();
    const saved = await this.prisma.savedVoucher.findUnique({
      where: { userId_voucherId: { userId, voucherId: v.id } },
    });
    if (!saved) {
      if (v.endAt <= now) throw new AppError(409, 'VOUCHER_ENDED', 'Voucher đã kết thúc.');
      if (v.usedCount >= v.quantity) {
        throw new AppError(409, 'VOUCHER_SOLD_OUT', 'Voucher đã hết lượt.');
      }
      await this.prisma.savedVoucher.createMany({
        data: [{ userId, voucherId: v.id }],
        skipDuplicates: true,
      });
    }
    const usedByMe = await this.prisma.voucherUsage.count({
      where: { userId, voucherId: v.id, returnedAt: null },
    });
    const row = await this.prisma.savedVoucher.findUniqueOrThrow({
      where: { userId_voucherId: { userId, voucherId: v.id } },
    });
    return {
      ...toVoucherView(v, now),
      shop: v.shop ? { id: v.shop.id, name: v.shop.name ?? '', logoUrl: v.shop.logoUrl } : null,
      savedAt: row.createdAt,
      usedByMe,
    };
  }

  /** Bỏ voucher khỏi kho. Không có trong kho cũng trả thành công */
  async remove(userId: string, voucherId: string): Promise<void> {
    await this.prisma.savedVoucher.deleteMany({ where: { userId, voucherId } });
  }
}

/**
 * Tự lưu các mã người mua gõ ở checkout (còn hạn, có thật). Mã sai, hết hạn thì bỏ qua: checkout tự báo lỗi
 * của mã đó.
 */
export async function saveTypedVouchers(
  db: Prisma.TransactionClient | PrismaService,
  userId: string,
  codes: string[],
): Promise<void> {
  if (codes.length === 0) return;
  const found = await db.voucher.findMany({
    where: { code: { in: codes }, endAt: { gt: new Date() } },
    select: { id: true },
  });
  if (found.length === 0) return;
  await db.savedVoucher.createMany({
    data: found.map((v) => ({ userId, voucherId: v.id })),
    skipDuplicates: true,
  });
}
