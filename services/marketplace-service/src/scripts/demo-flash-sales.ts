/**
 * Flash Sale DEMO (FLS-01): đăng ký sẵn sản phẩm của các shop demo vào các khung từ lúc chạy seed tới hết ngày
 * hôm sau (giờ Việt Nam), hoặc tới hết ngày đặt ở biến DEMO_FLASH_SALE_UNTIL (YYYY-MM-DD, ví dụ đợt bảo vệ), để trang chủ, trang sản phẩm có Flash Sale thật khi trình diễn. Khung đã có hàng thì
 * bỏ qua (chạy lại không tạo trùng); khung đang chạy có sẵn một phần suất đã bán cho giống thật. Khung giờ đã
 * qua thì hết tác dụng: chạy lại `pnpm seed:demo` trước buổi demo.
 */
import { DEMO_SHOPS } from '@san/shared';
import type { AppConfig } from '../config';
import { sameProductKey } from '../catalog/same-product';
import { loadHours } from '../flash-sales/flash-hours.service';
import { parseHours, slotsBetween } from '../flash-sales/slots';
import type { PrismaService } from '../prisma.service';
import { randInt, seededRandom } from './demo-listings';

const DAY = 24 * 60 * 60 * 1000;
const VN_OFFSET = 7 * 60 * 60 * 1000;
/** Số sản phẩm mỗi khung, mức giảm (%) và số suất mỗi phân loại */
const PER_SLOT = 10;
const OFF_MIN = 12;
const OFF_MAX = 30;
const QUANTITY_MIN = 5;
const QUANTITY_MAX = 20;

/** Giá Flash kiểu cửa hàng: hàng triệu tròn xuống 10.000 rồi trừ 10.000, hàng rẻ tròn xuống 1.000 */
function flashPrice(price: number, off: number): number {
  const raw = Math.floor((price * (100 - off)) / 100);
  return price >= 1_000_000
    ? Math.floor(raw / 10_000) * 10_000 - 10_000
    : Math.floor(raw / 1_000) * 1_000;
}

/** Hết ngày cuối có Flash Sale demo (giờ Việt Nam): ngày trong `until` (YYYY-MM-DD), không có thì hết ngày mai */
export function flashSaleSeedEnd(now: Date, until?: string): Date {
  const m = until?.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const end = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]! + 1) - VN_OFFSET);
    if (Number.isNaN(end.getTime()) || end <= now) {
      throw new Error(`DEMO_FLASH_SALE_UNTIL=${until} không hợp lệ hoặc đã qua.`);
    }
    return end;
  }
  if (until?.trim())
    throw new Error(`DEMO_FLASH_SALE_UNTIL phải có dạng YYYY-MM-DD, đang là ${until}.`);
  return new Date(Math.floor((now.getTime() + VN_OFFSET) / DAY) * DAY - VN_OFFSET + 2 * DAY);
}

export async function seedDemoFlashSales(prisma: PrismaService, config: AppConfig): Promise<void> {
  const hours = await loadHours(prisma, parseHours(config.flashSaleHours));
  const now = new Date();
  const until = process.env.DEMO_FLASH_SALE_UNTIL;
  const slots = slotsBetween(now, flashSaleSeedEnd(now, until), hours);
  const taken = new Set(
    (
      await prisma.flashSaleItem.findMany({
        where: { startAt: { in: slots.map((s) => s.startAt) } },
        select: { startAt: true },
        distinct: ['startAt'],
      })
    ).map((r) => r.startAt.getTime()),
  );

  // Hàng bán chạy của các shop demo, xen kẽ shop để mỗi khung có nhiều shop
  const products = await prisma.product.findMany({
    where: {
      shopId: { in: Object.values(DEMO_SHOPS).map((s) => s.id) },
      status: 'ACTIVE',
      shop: { status: 'ACTIVE' },
    },
    include: { variants: { where: { active: true }, orderBy: { price: 'asc' } } },
    orderBy: [{ soldCount: 'desc' }, { id: 'asc' }],
  });
  const byShop = new Map<string, typeof products>();
  for (const p of products) byShop.set(p.shopId, [...(byShop.get(p.shopId) ?? []), p]);
  const pool: typeof products = [];
  for (let i = 0; pool.length < products.length; i++) {
    for (const list of byShop.values()) if (list[i]) pool.push(list[i]!);
  }
  if (!pool.length) return;

  let created = 0;
  for (const [index, slot] of slots.entries()) {
    if (taken.has(slot.startAt.getTime())) continue;
    const running = slot.startAt <= now;
    const rnd = seededRandom(`flash-${slot.startAt.toISOString()}`);
    // Mỗi khung một nhóm khác nhau trong danh sách hàng bán chạy, mỗi mẫu máy chỉ một shop trong khung
    const picked: typeof pool = [];
    const models = new Set<string>();
    for (let k = 0; k < pool.length && picked.length < PER_SLOT; k++) {
      const p = pool[(index * 7 + k) % pool.length]!;
      const model = sameProductKey(p.name) || p.id;
      if (models.has(model)) continue;
      models.add(model);
      picked.push(p);
    }
    const rows = [];
    for (const p of picked) {
      const off = randInt(rnd, OFF_MIN, OFF_MAX);
      for (const v of p.variants.filter((x) => x.stock - x.reserved > 0).slice(0, 2)) {
        const price = flashPrice(v.price, off);
        if (price < 1_000 || price > Math.floor(v.price * 0.9)) continue;
        const quantity = Math.min(v.stock - v.reserved, randInt(rnd, QUANTITY_MIN, QUANTITY_MAX));
        rows.push({
          shopId: p.shopId,
          productId: p.id,
          variantId: v.id,
          startAt: slot.startAt,
          endAt: slot.endAt,
          flashPrice: price,
          quantity,
          sold: running ? Math.floor(quantity * (0.2 + rnd() * 0.5)) : 0,
        });
      }
    }
    await prisma.flashSaleItem.createMany({ data: rows, skipDuplicates: true });
    created += rows.length;
  }
  if (created)
    console.log(
      `Flash Sale demo: đăng ký ${created} phân loại vào các khung tới hết ${until?.trim() || 'ngày mai'}.`,
    );
}
