/**
 * Lịch sử mua bán DEMO: mỗi sản phẩm có vài đơn đã hoàn tất của 20 người mua demo (DEMO_REVIEWERS), mỗi đơn
 * một đánh giá (sao, nội dung, một phần có shop trả lời). Đánh giá phải gắn với dòng hàng đã mua (luật P6),
 * nên phải tạo đơn kèm theo.
 *
 * Đơn đặt cách đây 40–125 ngày, nằm ngoài khoảng 30 ngày mặc định của báo cáo. Đơn chỉ có ở marketplace:
 * ví seller và báo cáo tài chính (payment-service) không có các đơn này.
 * Chạy lại không tạo trùng: chỉ tạo cho sản phẩm demo (`demoNames`) chưa có đánh giá của người mua demo.
 */
import { DEMO_REVIEWERS, DEMO_SHOPS, DEMO_USERS, type DemoCity } from '@san/shared';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma';
import { randInt, seededRandom } from './demo-listings';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Phí sàn 5% (phần trăm × 100), giống cấu hình mặc định của payment-service */
const FEE_RATE = 500;

type Group = 'phone' | 'laptop' | 'tablet' | 'watch' | 'audio' | 'gaming' | 'accessory';

const GROUP_OF: Record<string, Group> = {
  iPhone: 'phone',
  Samsung: 'phone',
  Xiaomi: 'phone',
  OPPO: 'phone',
  MacBook: 'laptop',
  'Laptop Windows': 'laptop',
  PC: 'laptop',
  'Màn hình': 'laptop',
  iPad: 'tablet',
  'Máy tính bảng Android': 'tablet',
  'Apple Watch': 'watch',
  'Đồng hồ Android': 'watch',
  'Tai nghe': 'audio',
  Loa: 'audio',
  'Máy chơi game': 'gaming',
  'Tay cầm & phụ kiện': 'gaming',
};

const GOOD: Record<Group, string[]> = {
  phone: [
    'Máy đẹp, nguyên seal, kích hoạt bảo hành điện tử ngay tại chỗ. Pin dùng cả ngày vẫn còn khoảng 30%.',
    'Giao nhanh hơn dự kiến, hộp còn nguyên tem. Camera chụp đêm đẹp hơn máy cũ của mình nhiều.',
    'Shop tư vấn nhiệt tình, chọn đúng màu mình thích. Màn hình sáng, vuốt mượt.',
    'Đóng gói kỹ, có chống sốc 2 lớp. Máy chạy mát, chơi game cả tiếng không nóng.',
    'Giá tốt hơn ngoài cửa hàng, hàng chính hãng đầy đủ phụ kiện. Sẽ ủng hộ shop tiếp.',
    'Dùng được một tuần mới đánh giá: sóng khỏe, loa to, sạc nhanh. Rất hài lòng.',
    'Mua tặng mẹ, mẹ khen máy nhẹ và chữ to dễ nhìn. Cảm ơn shop gói quà đẹp.',
    'Kiểm tra IMEI trùng hộp, máy mới 100%. Giao hàng gọi trước khi tới, rất chu đáo.',
  ],
  laptop: [
    'Máy nguyên seal, cài sẵn phần mềm cơ bản theo yêu cầu. Bàn phím gõ êm, màn hình đẹp.',
    'Pin trâu, đi học cả ngày không cần mang sạc. Máy mỏng nhẹ bỏ balo rất gọn.',
    'Shop đóng gói rất kỹ, thùng carton dày. Máy chạy mượt, mở nhiều tab không giật.',
    'Màn hình màu chuẩn, làm đồ họa ổn. Giao nhanh trong 2 ngày.',
    'Tư vấn đúng nhu cầu, không ép mua cấu hình cao. Máy chạy êm, quạt gần như không kêu.',
    'Hàng chính hãng, có hóa đơn đầy đủ. Kích hoạt bảo hành online được luôn.',
  ],
  tablet: [
    'Máy đẹp, màn hình to xem phim rất đã. Con mình học online dùng rất ổn.',
    'Pin tốt, dùng 2 ngày mới sạc. Loa to, âm thanh rõ.',
    'Đóng gói cẩn thận, máy mới nguyên seal. Ghi chú bằng bút rất mượt.',
    'Giá tốt, giao nhanh. Máy nhẹ cầm lâu không mỏi tay.',
    'Shop hỗ trợ cài đặt ban đầu qua chat rất nhiệt tình.',
  ],
  watch: [
    'Đồng hồ đẹp, đeo cả ngày không vướng. Đo nhịp tim và giấc ngủ khá chính xác.',
    'Pin dùng được hơn một ngày, kết nối điện thoại nhanh. Dây đeo mềm.',
    'Hàng chính hãng, có dán màn hình miễn phí. Màn hình sáng, ra nắng vẫn nhìn rõ.',
    'Mua tặng bạn trai, bạn ấy rất thích. Shop gói hộp quà đẹp.',
    'Theo dõi chạy bộ ổn, GPS bắt nhanh. Giao hàng nhanh.',
  ],
  audio: [
    'Âm thanh hay, bass chắc. Chống ồn tốt, đi xe buýt không còn nghe tiếng ồn.',
    'Kết nối nhanh, đeo lâu không đau tai. Pin dùng cả tuần mới sạc hộp.',
    'Hàng chính hãng, check serial ok. Loa to, mang đi dã ngoại rất hợp.',
    'Đóng gói kỹ, giao nhanh. Mic đàm thoại rõ, họp online ổn.',
    'Giá tốt hơn nhiều chỗ khác, âm thanh trong và chi tiết.',
  ],
  gaming: [
    'Máy chạy êm, tải game nhanh. Shop test máy trước khi giao, có video gửi kèm.',
    'Tay cầm rung rất đã, pin ổn. Kết nối với máy tính cũng dễ.',
    'Hàng chính hãng, đủ phụ kiện. Con trai mình rất thích.',
    'Đóng gói chắc chắn, giao trong ngày. Hình ảnh đẹp trên màn hình 4K.',
    'Giá tốt, shop tư vấn chọn thêm game hợp lý.',
  ],
  accessory: [
    'Sạc nhanh đúng như mô tả, cục sạc không nóng. Hàng có tem chính hãng.',
    'Chất lượng tốt, giá rẻ hơn ngoài cửa hàng. Giao nhanh.',
    'Đóng gói gọn gàng, sản phẩm đúng mô tả. Sẽ mua thêm cho người nhà.',
    'Dùng rất ổn sau một tuần, không có lỗi gì. Shop phản hồi nhanh.',
    'Hàng đẹp, chắc tay. Đáng tiền.',
  ],
};

const USED_GOOD = [
  'Máy cũ nhưng đẹp như mới, không trầy xước. Pin còn 92%, đúng như shop báo.',
  'Giá rẻ hơn máy mới nhiều mà dùng không khác gì. Shop cho xem máy qua video trước khi gửi.',
  'Máy zin, Face ID và camera hoạt động tốt. Có bảo hành 6 tháng nên yên tâm.',
  'Viền có vết xước rất nhẹ, không đáng kể. Máy chạy mượt, đáng tiền.',
];

const OK = [
  'Sản phẩm ổn, đúng mô tả. Giao hàng hơi lâu hơn dự kiến một chút.',
  'Hàng dùng tạm ổn, đóng gói hơi sơ sài nhưng sản phẩm không sao.',
  'Chất lượng được so với giá. Shop trả lời tin nhắn hơi chậm.',
  'Dùng ổn, chưa thấy lỗi gì. Hộp hơi móp góc do vận chuyển.',
];

const BAD = [
  'Giao chậm hơn hẹn 3 ngày, hộp bị móp. Sản phẩm vẫn dùng được.',
  'Hàng giao thiếu túi chống sốc, may là máy không sao. Mong shop đóng gói kỹ hơn.',
  'Shop phản hồi chậm khi mình hỏi về bảo hành.',
];

const REPLY_GOOD = [
  'Cảm ơn anh/chị đã tin tưởng ủng hộ shop. Chúc anh/chị dùng máy vui vẻ!',
  'Shop cảm ơn đánh giá của mình ạ. Cần hỗ trợ gì cứ nhắn shop nhé.',
  'Cảm ơn anh/chị nhiều. Hẹn gặp lại anh/chị ở những đơn hàng sau ạ.',
];

const REPLY_BAD = [
  'Shop xin lỗi vì trải nghiệm chưa tốt. Shop đã nhắc bộ phận đóng gói và sẽ cải thiện ngay ạ.',
  'Shop rất tiếc về sự cố vận chuyển. Anh/chị nhắn shop để được hỗ trợ thêm nhé.',
];

const pick = <T>(rnd: () => number, list: T[]): T => list[Math.floor(rnd() * list.length)]!;

/** Phân bố sao gần giống sàn thật: phần lớn 5 sao, ít 1–2 sao */
function rating(rnd: () => number): number {
  const x = rnd();
  if (x < 0.7) return 5;
  if (x < 0.9) return 4;
  if (x < 0.96) return 3;
  if (x < 0.98) return 2;
  return 1;
}

/** Số đánh giá theo số đã bán: hàng bán chạy nhiều đánh giá hơn, tối đa bằng số người mua demo */
function reviewCount(sold: number, rnd: () => number): number {
  if (sold <= 0) return 0;
  const n = Math.round(Math.log2(sold / 10 + 1) * 1.6) + randInt(rnd, 0, 2);
  return Math.max(1, Math.min(n, DEMO_REVIEWERS.length - 2));
}

/** Mã đơn giống checkout: YYMMDD theo giờ Việt Nam + 6 ký tự */
function orderCode(at: Date, rnd: () => number): string {
  const vn = new Date(at.getTime() + 7 * HOUR).toISOString();
  let code = vn.slice(2, 4) + vn.slice(5, 7) + vn.slice(8, 10);
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)];
  return code;
}

interface Address {
  provinceId: number;
  districtId: number;
  wardCode: string;
  text: string;
}

/**
 * Người mua demo theo dõi khoảng 3/4 số shop đã mua (dòng thật trong shop_follows, không sửa số đếm).
 * Chạy lại không tạo trùng.
 */
export async function seedDemoFollows(prisma: PrismaService): Promise<void> {
  const reviewerIds = DEMO_REVIEWERS.map((r) => r.id);
  const now = Date.now();
  let added = 0;
  for (const shop of Object.values(DEMO_SHOPS)) {
    const buyers = await prisma.order.findMany({
      where: { buyerId: { in: reviewerIds }, shopOrders: { some: { shopId: shop.id } } },
      select: { buyerId: true },
      distinct: ['buyerId'],
      orderBy: { buyerId: 'asc' },
    });
    const rnd = seededRandom(`follow:${shop.id}`);
    const data = buyers
      .filter(() => rnd() < 0.75)
      .map((b) => ({
        userId: b.buyerId,
        shopId: shop.id,
        createdAt: new Date(now - randInt(rnd, 5, 35) * DAY),
      }));
    added += (await prisma.shopFollow.createMany({ data, skipDuplicates: true })).count;
  }
  console.log(`Thêm ${added} lượt theo dõi shop.`);
}

export async function seedDemoHistory(
  prisma: PrismaService,
  demoNames: Set<string>,
): Promise<void> {
  // Địa chỉ nhận của người mua: huyện/xã đầu tiên của tỉnh (dữ liệu mẫu hoặc GHN thật)
  const addresses = new Map<DemoCity, Address>();
  for (const city of ['Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng'] as DemoCity[]) {
    const province = await prisma.province.findFirst({
      where: { name: { contains: city }, districts: { some: { wards: { some: {} } } } },
      orderBy: { id: 'asc' },
      include: {
        districts: {
          where: { wards: { some: {} } },
          take: 1,
          orderBy: { id: 'asc' },
          include: { wards: { take: 1 } },
        },
      },
    });
    const district = province?.districts[0];
    const ward = district?.wards[0];
    if (!province || !district || !ward) continue;
    addresses.set(city, {
      provinceId: province.id,
      districtId: district.id,
      wardCode: ward.code,
      text: `${ward.name}, ${district.name}, ${province.name}`,
    });
  }
  const fallback = addresses.values().next().value;
  if (!fallback) throw new Error('Chưa có danh sách tỉnh/huyện/xã để tạo đơn demo.');

  const reviewerIds = DEMO_REVIEWERS.map((r) => r.id);
  const now = Date.now();

  for (const [code, shop] of Object.entries(DEMO_SHOPS)) {
    const reviewed = await prisma.review.findMany({
      where: { shopId: shop.id, buyerId: { in: reviewerIds } },
      select: { productId: true },
      distinct: ['productId'],
    });
    const products = await prisma.product.findMany({
      where: {
        shopId: shop.id,
        status: 'ACTIVE',
        name: { in: [...demoNames] },
        id: { notIn: reviewed.map((r) => r.productId) },
      },
      include: {
        category: { select: { name: true } },
        variants: { where: { active: true }, orderBy: { sort: 'asc' } },
        images: { orderBy: { sort: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const orders: Prisma.OrderCreateManyInput[] = [];
    const shopOrders: Prisma.ShopOrderCreateManyInput[] = [];
    const items: Prisma.OrderItemCreateManyInput[] = [];
    const history: Prisma.OrderHistoryCreateManyInput[] = [];
    const reviews: Prisma.ReviewCreateManyInput[] = [];
    const counters: Array<{ id: string; count: number; total: number; sold: number }> = [];
    const codes = new Set<string>();

    for (const p of products) {
      if (!p.variants.length) continue;
      const rnd = seededRandom(`history:${p.id}`);
      const n = reviewCount(p.soldCount, rnd);
      const group = GROUP_OF[p.category.name] ?? 'accessory';
      const buyers = [...DEMO_REVIEWERS].sort(() => rnd() - 0.5).slice(0, n);
      let total = 0;
      let sold = 0;

      for (const buyer of buyers) {
        const v = pick(rnd, p.variants);
        const quantity = v.price < 2_000_000 && rnd() < 0.25 ? 2 : 1;
        const created = new Date(now - randInt(rnd, 40, 125) * DAY - randInt(rnd, 0, 20) * HOUR);
        const confirmed = new Date(created.getTime() + randInt(rnd, 1, 5) * HOUR);
        const picked = new Date(created.getTime() + DAY + randInt(rnd, 0, 8) * HOUR);
        const delivered = new Date(picked.getTime() + randInt(rnd, 1, 3) * DAY);
        const completed = new Date(delivered.getTime() + 3 * DAY);
        const reviewed = new Date(delivered.getTime() + randInt(rnd, 2, 60) * HOUR);
        const cod = rnd() < 0.4;
        const subtotal = v.price * quantity;
        const shippingFee = randInt(rnd, 2, 4) * 10_000 + 5_000;
        const orderTotal = subtotal + shippingFee;
        const fee = Math.floor((subtotal * FEE_RATE) / 10_000);
        let orderCodeValue = orderCode(created, rnd);
        while (codes.has(orderCodeValue)) orderCodeValue = orderCode(created, rnd);
        codes.add(orderCodeValue);

        const orderId = randomUUID();
        const shopOrderId = randomUUID();
        const itemId = randomUUID();
        const address = addresses.get(buyer.city) ?? fallback;
        const variantName = [v.option1Value, v.option2Value].filter(Boolean).join(', ');
        const image =
          p.images.find((i) => i.option1Value && i.option1Value === v.option1Value)?.url ??
          p.images.find((i) => i.option1Value === null)?.url ??
          p.images[0]?.url ??
          null;

        orders.push({
          id: orderId,
          code: orderCodeValue,
          buyerId: buyer.id,
          buyerName: buyer.fullName,
          buyerEmail: buyer.email,
          paymentMethod: cod ? 'COD' : 'VNPAY',
          receiverName: buyer.fullName,
          receiverPhone: buyer.phone,
          provinceId: address.provinceId,
          districtId: address.districtId,
          wardCode: address.wardCode,
          address: `${randInt(rnd, 3, 220)} đường số ${randInt(rnd, 1, 30)}, ${address.text}`,
          subtotal,
          shippingFee,
          total: orderTotal,
          paymentStatus: cod ? 'COD' : 'PAID',
          checkStatus: 'PASSED',
          paidAt: cod ? null : new Date(created.getTime() + 3 * 60 * 1000),
          createdAt: created,
          updatedAt: completed,
        });
        shopOrders.push({
          id: shopOrderId,
          code: `${orderCodeValue}-1`,
          orderId,
          shopId: shop.id,
          shopName: shop.name,
          status: 'COMPLETED',
          subtotal,
          shippingFee,
          shippingFeeSource: 'FIXED',
          total: orderTotal,
          platformFeeRate: FEE_RATE,
          platformFee: fee,
          sellerAmount: subtotal - fee,
          codAmount: cod ? orderTotal : 0,
          confirmedAt: confirmed,
          pickedAt: picked,
          deliveredAt: delivered,
          completedAt: completed,
          createdAt: created,
          updatedAt: completed,
        });
        items.push({
          id: itemId,
          shopOrderId,
          productId: p.id,
          variantId: v.id,
          productName: p.name.slice(0, 120),
          variantName: variantName.slice(0, 80),
          image,
          price: v.price,
          originalPrice: v.originalPrice,
          quantity,
          weight: p.weight,
        });
        const steps: Array<[Prisma.OrderHistoryCreateManyInput['toStatus'], Date, string | null]> =
          [
            ['TO_CONFIRM', created, null],
            ['CONFIRMED', confirmed, shop.owner.fullName],
            ['SHIPPING', picked, null],
            ['DELIVERED', delivered, null],
            ['COMPLETED', completed, null],
          ];
        let from: Prisma.OrderHistoryCreateManyInput['fromStatus'] = null;
        for (const [to, at, actorName] of steps) {
          history.push({
            shopOrderId,
            fromStatus: from,
            toStatus: to,
            actorType: actorName ? 'SELLER' : 'SYSTEM',
            actorId: actorName ? shop.owner.id : null,
            actorName,
            createdAt: at,
          });
          from = to;
        }

        const stars = rating(rnd);
        const used = code === 'H';
        const content =
          stars >= 4
            ? rnd() < 0.12
              ? ''
              : pick(rnd, used && rnd() < 0.7 ? USED_GOOD : GOOD[group])
            : stars === 3
              ? pick(rnd, OK)
              : pick(rnd, BAD);
        const replied = stars <= 3 ? rnd() < 0.8 : rnd() < 0.35;
        reviews.push({
          orderItemId: itemId,
          shopOrderId,
          productId: p.id,
          shopId: shop.id,
          buyerId: buyer.id,
          buyerName: buyer.fullName,
          variantName: variantName.slice(0, 80),
          rating: stars,
          content,
          sellerReply: replied ? pick(rnd, stars <= 3 ? REPLY_BAD : REPLY_GOOD) : null,
          sellerRepliedAt: replied
            ? new Date(reviewed.getTime() + randInt(rnd, 1, 20) * HOUR)
            : null,
          createdAt: reviewed,
          updatedAt: reviewed,
        });
        total += stars;
        sold += quantity;
      }
      if (buyers.length) counters.push({ id: p.id, count: buyers.length, total, sold });
    }

    if (!reviews.length) continue;
    // Mã đơn trùng với đơn đã có (rất hiếm): đổi ký tự cuối tới khi không trùng
    const taken = new Set(
      (
        await prisma.order.findMany({
          where: { code: { in: [...codes] } },
          select: { code: true },
        })
      ).map((o) => o.code),
    );
    if (taken.size) {
      const fix = seededRandom(`fix:${shop.id}`);
      for (const o of orders) {
        if (!taken.has(o.code)) continue;
        let next = o.code;
        while (taken.has(next) || codes.has(next)) next = orderCode(o.createdAt as Date, fix);
        codes.add(next);
        for (const so of shopOrders) if (so.orderId === o.id) so.code = `${next}-1`;
        o.code = next;
      }
    }

    await prisma.$transaction(
      async (tx) => {
        await tx.order.createMany({ data: orders });
        await tx.shopOrder.createMany({ data: shopOrders });
        await tx.orderItem.createMany({ data: items });
        await tx.orderHistory.createMany({ data: history });
        await tx.review.createMany({ data: reviews });
        for (const c of counters) {
          await tx.$executeRaw`
            UPDATE products
            SET rating_count = rating_count + ${c.count},
                rating_total = rating_total + ${c.total},
                sold_count = GREATEST(sold_count, ${c.sold})
            WHERE id = ${c.id}::uuid`;
        }
        const count = counters.reduce((a, c) => a + c.count, 0);
        const sum = counters.reduce((a, c) => a + c.total, 0);
        await tx.$executeRaw`
          UPDATE shops SET rating_count = rating_count + ${count}, rating_total = rating_total + ${sum}
          WHERE id = ${shop.id}::uuid`;
      },
      { timeout: 120_000 },
    );
    console.log(`Shop ${shop.name}: thêm ${orders.length} đơn cũ đã hoàn tất kèm đánh giá.`);
  }
}

/** Khoảng 1/4 đánh giá 4–5 sao của người mua demo có ảnh */
const PHOTO_REVIEW_RATE = 0.25;
const MAX_REVIEW_PHOTOS = 3;

/**
 * Thêm ảnh vào một phần đánh giá demo (4–5 sao, chưa có ảnh) cho giống sàn thật. Ảnh là ảnh của chính sản
 * phẩm đó, ảnh đúng màu đã mua đứng đầu. Chọn đánh giá nào và bao nhiêu ảnh theo mã đánh giá (cố định), nên
 * chạy lại seed không thêm lần nữa; đánh giá người dùng tự viết không bị đụng tới.
 */
export async function seedDemoReviewImages(prisma: PrismaService): Promise<void> {
  const reviews = await prisma.review.findMany({
    where: {
      buyerId: { in: DEMO_REVIEWERS.map((r) => r.id) },
      rating: { gte: 4 },
      images: { isEmpty: true },
    },
    select: {
      id: true,
      updatedAt: true,
      orderItem: { select: { image: true } },
      product: {
        select: { images: { select: { url: true }, orderBy: { sort: 'asc' } } },
      },
    },
  });
  let updated = 0;
  for (const r of reviews) {
    const rnd = seededRandom(`review-photo-${r.id}`);
    if (rnd() >= PHOTO_REVIEW_RATE) continue;
    const urls = [
      ...new Set([r.orderItem.image, ...r.product.images.map((i) => i.url)].filter(Boolean)),
    ] as string[];
    if (!urls.length) continue;
    const count = Math.min(urls.length, randInt(rnd, 1, MAX_REVIEW_PHOTOS));
    // Giữ nguyên updatedAt: thêm ảnh demo không phải là người mua sửa đánh giá
    await prisma.review.update({
      where: { id: r.id },
      data: { images: urls.slice(0, count), updatedAt: r.updatedAt },
    });
    updated++;
  }
  if (updated) console.log(`Thêm ảnh cho ${updated} đánh giá demo.`);
}

/** Số đơn đã hoàn tất của buyer@example.com: đủ để đơn COD lớn của tài khoản này không bị giữ (tài liệu 27) */
const BUYER_PAST_ORDERS = 3;

/**
 * Lịch sử mua của buyer@example.com (tài liệu 27): vài đơn COD đã giao thành công cách đây 90–150 ngày, để khi trình
 * diễn đơn COD lớn của tài khoản này tự qua kiểm tra. Tài khoản khachmoi@example.com cố ý không có lịch sử (đơn COD
 * lớn bị giữ chờ admin). Không kèm đánh giá (đã quá hạn đánh giá). Đã có đủ đơn hoàn tất thì bỏ qua.
 */
export async function seedDemoBuyerHistory(prisma: PrismaService): Promise<void> {
  const buyer = DEMO_USERS.buyer;
  const done = await prisma.order.count({
    where: {
      buyerId: buyer.id,
      shopOrders: { some: { status: { in: ['DELIVERED', 'COMPLETED'] } } },
    },
  });
  if (done >= BUYER_PAST_ORDERS) return;
  const ward = await prisma.ward.findFirst({
    where: { district: { province: { name: { contains: 'Hà Nội' } } } },
    include: { district: { include: { province: true } } },
    orderBy: { code: 'asc' },
  });
  if (!ward) throw new Error('Chưa có danh sách tỉnh/huyện/xã để tạo đơn demo.');
  const rnd = seededRandom('buyer-history');
  const now = Date.now();
  const shops = Object.values(DEMO_SHOPS).slice(0, BUYER_PAST_ORDERS - done);
  for (const [i, shop] of shops.entries()) {
    const product = await prisma.product.findFirst({
      where: { shopId: shop.id, status: 'ACTIVE' },
      include: {
        variants: { where: { active: true }, orderBy: { sort: 'asc' }, take: 1 },
        images: { orderBy: { sort: 'asc' }, take: 1 },
      },
      orderBy: { createdAt: 'asc' },
    });
    const v = product?.variants[0];
    if (!product || !v) continue;
    const created = new Date(now - (90 + i * 25) * DAY);
    const confirmed = new Date(created.getTime() + 2 * HOUR);
    const picked = new Date(created.getTime() + DAY);
    const delivered = new Date(picked.getTime() + 2 * DAY);
    const completed = new Date(delivered.getTime() + 3 * DAY);
    const shippingFee = 35_000;
    const total = v.price + shippingFee;
    const fee = Math.floor((v.price * FEE_RATE) / 10_000);
    let code = orderCode(created, rnd);
    while (await prisma.order.findUnique({ where: { code } })) code = orderCode(created, rnd);
    const orderId = randomUUID();
    const shopOrderId = randomUUID();
    const steps: Array<[Prisma.OrderHistoryCreateManyInput['toStatus'], Date, boolean]> = [
      ['TO_CONFIRM', created, false],
      ['CONFIRMED', confirmed, true],
      ['SHIPPING', picked, false],
      ['DELIVERED', delivered, false],
      ['COMPLETED', completed, false],
    ];
    await prisma.$transaction(async (tx) => {
      await tx.order.create({
        data: {
          id: orderId,
          code,
          buyerId: buyer.id,
          buyerName: buyer.fullName,
          buyerEmail: buyer.email,
          paymentMethod: 'COD',
          receiverName: buyer.fullName,
          receiverPhone: buyer.phone,
          provinceId: ward.district.province.id,
          districtId: ward.district.id,
          wardCode: ward.code,
          address: `12 Tràng Tiền, ${ward.name}, ${ward.district.name}, ${ward.district.province.name}`,
          subtotal: v.price,
          shippingFee,
          total,
          paymentStatus: 'COD',
          checkStatus: 'PASSED',
          createdAt: created,
          updatedAt: completed,
        },
      });
      await tx.shopOrder.create({
        data: {
          id: shopOrderId,
          code: `${code}-1`,
          orderId,
          shopId: shop.id,
          shopName: shop.name,
          status: 'COMPLETED',
          subtotal: v.price,
          shippingFee,
          shippingFeeSource: 'FIXED',
          total,
          platformFeeRate: FEE_RATE,
          platformFee: fee,
          sellerAmount: v.price - fee,
          codAmount: total,
          confirmedAt: confirmed,
          pickedAt: picked,
          deliveredAt: delivered,
          completedAt: completed,
          createdAt: created,
          updatedAt: completed,
        },
      });
      await tx.orderItem.create({
        data: {
          shopOrderId,
          productId: product.id,
          variantId: v.id,
          productName: product.name.slice(0, 120),
          variantName: [v.option1Value, v.option2Value].filter(Boolean).join(', ').slice(0, 80),
          image: product.images[0]?.url ?? null,
          price: v.price,
          originalPrice: v.originalPrice,
          quantity: 1,
          weight: product.weight,
        },
      });
      let from: Prisma.OrderHistoryCreateManyInput['fromStatus'] = null;
      for (const [to, at, bySeller] of steps) {
        await tx.orderHistory.create({
          data: {
            shopOrderId,
            fromStatus: from,
            toStatus: to,
            actorType: bySeller ? 'SELLER' : 'SYSTEM',
            actorId: bySeller ? shop.owner.id : null,
            actorName: bySeller ? shop.owner.fullName : null,
            createdAt: at,
          },
        });
        from = to;
      }
    });
  }
  console.log(`${buyer.email}: thêm lịch sử ${shops.length} đơn COD đã giao thành công.`);
}
