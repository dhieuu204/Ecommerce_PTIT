/**
 * Chuẩn bị và kiểm kết quả bài thử tải Flash Sale (tài liệu 20). Chỉ dùng cho kiểm thử, ghi rõ trong nhật ký tồn.
 *
 *   node dist/scripts/loadtest.js prepare   Chọn 1 sản phẩm rẻ (dưới mức đơn COD phải duyệt) của Galaxy Hub, đặt
 *                                           LOADTEST_QUANTITY suất (mặc định 10) vào khung Flash Sale đang chạy,
 *                                           bổ sung tồn nếu thiếu. In mã sản phẩm, phân loại cho k6.
 *   node dist/scripts/loadtest.js verify    Đối chiếu: số suất, số đã bán, số dòng đơn còn hiệu lực có giá Flash,
 *                                           số đơn thử tải. Báo "KHÔNG BÁN VƯỢT SUẤT" khi khớp.
 *
 * Đơn thử tải do k6 tự hủy qua API (cleanup.js), đi đúng luồng hủy của người mua: trả tồn, trả suất.
 */
import '../env';
import { DEMO_SHOPS } from '@san/shared';
import { AppConfig } from '../config';
import { loadHours } from '../flash-sales/flash-hours.service';
import { parseHours, slotAt } from '../flash-sales/slots';
import { PrismaService } from '../prisma.service';

/** Đơn COD từ 3 triệu phải chờ sàn duyệt; chọn hàng rẻ để đơn đi thẳng tới shop */
const PRICE_MAX = 2_000_000;
const STOCK_MIN = 200;

async function pick(prisma: PrismaService) {
  const id = process.env.LOADTEST_PRODUCT_ID?.trim();
  const product = await prisma.product.findFirst({
    where: id
      ? { id }
      : {
          shopId: DEMO_SHOPS.B.id,
          status: 'ACTIVE',
          variants: { some: { active: true, price: { gte: 100_000, lte: PRICE_MAX } } },
        },
    include: {
      shop: { select: { id: true, ownerId: true, status: true, name: true } },
      variants: { where: { active: true }, orderBy: { price: 'asc' } },
    },
    orderBy: [{ soldCount: 'desc' }, { id: 'asc' }],
  });
  if (!product) throw new Error('Không tìm thấy sản phẩm để thử tải: chạy seed:demo trước.');
  const variant = product.variants[0];
  if (!variant) throw new Error('Sản phẩm không có phân loại đang bán.');
  return { product, variant };
}

async function prepare(prisma: PrismaService, config: AppConfig) {
  const quantity = Math.max(1, Number(process.env.LOADTEST_QUANTITY) || 10);
  const { product, variant } = await pick(prisma);
  if (product.shop.status !== 'ACTIVE')
    throw new Error(`Shop ${product.shop.name} không hoạt động.`);
  const slot = slotAt(new Date(), await loadHours(prisma, parseHours(config.flashSaleHours)));

  await prisma.$transaction(async (tx) => {
    // Đủ tồn để phần mua giá thường (sau khi hết suất) không bị chặn vì hết hàng
    const free = variant.stock - variant.reserved;
    if (free < STOCK_MIN) {
      const add = STOCK_MIN - free;
      const updated = await tx.productVariant.update({
        where: { id: variant.id },
        data: { stock: { increment: add } },
      });
      await tx.stockHistory.create({
        data: {
          variantId: variant.id,
          change: add,
          stockAfter: updated.stock,
          reason: 'Thử tải Flash Sale: bổ sung tồn',
          createdBy: product.shop.ownerId,
        },
      });
    }
    const flashPrice = Math.floor((variant.price * 0.8) / 1_000) * 1_000;
    // Suất đã bán = dòng đơn còn hiệu lực (sau khi dọn đơn thử là 0)
    const existing = await tx.flashSaleItem.findUnique({
      where: { variantId_startAt: { variantId: variant.id, startAt: slot.startAt } },
    });
    const sold = existing ? await activeFlashLines(tx, existing.id) : 0;
    await tx.flashSaleItem.upsert({
      where: { variantId_startAt: { variantId: variant.id, startAt: slot.startAt } },
      create: {
        shopId: product.shopId,
        productId: product.id,
        variantId: variant.id,
        startAt: slot.startAt,
        endAt: slot.endAt,
        flashPrice,
        quantity: sold + quantity,
        sold,
      },
      update: { flashPrice, quantity: sold + quantity, sold, removedAt: null, removedReason: null },
    });
  });
  const vn = (d: Date) => d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  console.log(`Sản phẩm: ${product.name} (${product.shop.name})`);
  console.log(`Khung Flash Sale: ${vn(slot.startAt)} → ${vn(slot.endAt)}, ${quantity} suất mới`);
  console.log(`PRODUCT_ID=${product.id}`);
  console.log(`VARIANT_ID=${variant.id}`);
}

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** Dòng đơn có giá Flash của suất này mà đơn con chưa bị hủy */
async function activeFlashLines(db: PrismaService | Tx, flashItemId: string): Promise<number> {
  const r = await db.orderItem.aggregate({
    where: { flashSaleItemId: flashItemId, shopOrder: { status: { not: 'CANCELLED' } } },
    _sum: { quantity: true },
  });
  return r._sum.quantity ?? 0;
}

async function verify(prisma: PrismaService, config: AppConfig) {
  const { product, variant } = await pick(prisma);
  const slot = slotAt(new Date(), await loadHours(prisma, parseHours(config.flashSaleHours)));
  const item = await prisma.flashSaleItem.findUnique({
    where: { variantId_startAt: { variantId: variant.id, startAt: slot.startAt } },
  });
  if (!item) throw new Error('Khung đang chạy chưa có suất thử tải: chạy prepare trước.');
  const lines = await activeFlashLines(prisma, item.id);
  const orders = await prisma.shopOrder.groupBy({
    by: ['status'],
    where: {
      order: { buyerEmail: { startsWith: 'loadtest' }, createdAt: { gte: slot.startAt } },
      items: { some: { productId: product.id } },
    },
    _count: { _all: true },
  });
  const fresh = await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
  console.log(`Sản phẩm: ${product.name}`);
  console.log(
    `Suất Flash: ${item.quantity}, đã bán: ${item.sold}, dòng đơn giá Flash còn hiệu lực: ${lines}`,
  );
  console.log(
    `Đơn thử tải theo trạng thái: ${orders.map((o) => `${o.status} ${o._count._all}`).join(', ') || 'không có'}`,
  );
  console.log(`Tồn hiện tại: ${fresh.stock} (đang giữ ${fresh.reserved})`);
  const ok = item.sold <= item.quantity && item.sold === lines;
  console.log(
    ok ? 'KẾT QUẢ: KHÔNG BÁN VƯỢT SUẤT, số đã bán khớp số đơn.' : 'KẾT QUẢ: LỆCH, cần kiểm tra!',
  );
  if (!ok) process.exitCode = 2;
}

async function main() {
  const command = process.argv[2];
  const prisma = new PrismaService();
  const config = new AppConfig();
  try {
    if (command === 'prepare') await prepare(prisma, config);
    else if (command === 'verify') await verify(prisma, config);
    else throw new Error('Dùng: loadtest.js prepare | verify');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
