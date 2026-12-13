import type { ProductVariant, Shop } from '../generated/prisma';
import { OrderLifecycle, SYSTEM } from '../src/orders/order-lifecycle.service';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;
const HOUR = 3_600_000;

describeDb('Flash Sale (FLS-01..03)', () => {
  let t: TestApp;
  let seller: User;
  let buyer: User;
  let shop: Shop;
  let productId: string;
  /** 2 phân loại: Đen 1.000.000đ (tồn 10), Trắng 2.000.000đ (tồn 3) */
  let black: ProductVariant;
  let white: ProductVariant;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    seller = makeUser('Chủ Shop');
    buyer = makeUser('Người Mua');
    shop = await makeShop(t.prisma, seller.id, { name: 'Shop Flash' });
    const made = await makeProduct(t.prisma, shop.id, {
      name: 'Điện thoại Flash',
      option1Name: 'Màu',
      variants: [
        { option1Value: 'Đen', price: 1_000_000, stock: 10 },
        { option1Value: 'Trắng', price: 2_000_000, originalPrice: 2_500_000, stock: 3 },
      ],
    });
    productId = made.product.id;
    [black, white] = made.variants as [ProductVariant, ProductVariant];
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const sellerSlots = async () =>
    (await t.http().get(`${API}/shops/me/flash-sales/slots`).set(auth(seller)).expect(200)).body
      .slots as Array<{
      startAt: string;
      locked: boolean;
      running: boolean;
      myProductCount: number;
    }>;
  const register = (body: object, u: User = seller) =>
    t.http().put(`${API}/shops/me/flash-sales`).set(auth(u)).send(body);

  /** Đặt sẵn một dòng Flash Sale đang chạy (khung bất kỳ chứa lúc này) */
  const running = (variant: ProductVariant, data: { flashPrice: number; quantity: number }) =>
    t.prisma.flashSaleItem.create({
      data: {
        shopId: shop.id,
        productId,
        variantId: variant.id,
        startAt: new Date(Date.now() - HOUR),
        endAt: new Date(Date.now() + HOUR),
        ...data,
      },
    });

  async function addToCart(variantId: string, quantity: number, u: User = buyer) {
    const res = await t.http().post(`${API}/cart/items`).set(auth(u)).send({ variantId, quantity });
    expect(res.status).toBe(201);
    return res.body.itemId as string;
  }
  const preview = (itemIds: string[], u: User = buyer) =>
    t.http().post(`${API}/checkout/preview`).set(auth(u)).send({ itemIds, paymentMethod: 'COD' });
  const place = (checkoutId: string, u: User = buyer) =>
    t.http().post(`${API}/orders`).set(auth(u)).send({ checkoutId });
  async function buy(variantId: string, quantity: number, u: User = buyer) {
    const p = await preview([await addToCart(variantId, quantity, u)], u).expect(201);
    const res = await place(p.body.checkoutId, u).expect(201);
    return { preview: p.body, orderId: res.body.orderId as string };
  }

  describe('Shop đăng ký (FLS-01)', () => {
    it('khung đang chạy bị khóa, khung sắp tới đăng ký được; sửa thì bỏ phân loại không gửi lên', async () => {
      const slots = await sellerSlots();
      expect(slots[0]).toMatchObject({ running: true, locked: true });
      const next = slots.find((s) => !s.locked)!;
      expect(next.running).toBe(false);

      const res = await register({
        startAt: next.startAt,
        productId,
        variants: [
          { variantId: black.id, flashPrice: 900_000, quantity: 5 },
          { variantId: white.id, flashPrice: 1_500_000, quantity: 3 },
        ],
      }).expect(200);
      expect(res.body).toEqual([
        expect.objectContaining({
          productId,
          variants: [
            expect.objectContaining({ variantName: 'Đen', flashPrice: 900_000, quantity: 5 }),
            expect.objectContaining({ variantName: 'Trắng', flashPrice: 1_500_000, sold: 0 }),
          ],
        }),
      ]);
      expect((await sellerSlots()).find((s) => s.startAt === next.startAt)!.myProductCount).toBe(1);

      const edited = await register({
        startAt: next.startAt,
        productId,
        variants: [{ variantId: black.id, flashPrice: 850_000, quantity: 2 }],
      }).expect(200);
      expect(edited.body[0].variants).toEqual([
        expect.objectContaining({ variantId: black.id, flashPrice: 850_000, quantity: 2 }),
      ]);

      await t
        .http()
        .delete(`${API}/shops/me/flash-sales/${productId}`)
        .query({ startAt: next.startAt })
        .set(auth(seller))
        .expect(200, []);
    });

    it('giá chưa giảm đủ 10%, số suất vượt tồn, khung sai, khung đã bắt đầu đều bị chặn', async () => {
      const slots = await sellerSlots();
      const next = slots.find((s) => !s.locked)!;
      const bad = await register({
        startAt: next.startAt,
        productId,
        variants: [
          { variantId: black.id, flashPrice: 950_000, quantity: 1 },
          { variantId: white.id, flashPrice: 1_000_000, quantity: 4 },
        ],
      }).expect(400);
      expect(bad.body.details.fields).toEqual({
        'variants.0.flashPrice': expect.stringContaining('ít nhất 10%'),
        'variants.1.quantity': expect.stringContaining('(3)'),
      });

      const off = new Date(new Date(next.startAt).getTime() + 30 * 60_000).toISOString();
      const wrong = await register({
        startAt: off,
        productId,
        variants: [{ variantId: black.id, flashPrice: 800_000, quantity: 1 }],
      }).expect(400);
      expect(wrong.body.details.fields).toHaveProperty('startAt');

      const started = await register({
        startAt: slots[0]!.startAt,
        productId,
        variants: [{ variantId: black.id, flashPrice: 800_000, quantity: 1 }],
      }).expect(409);
      expect(started.body.code).toBe('FLASH_SALE_STARTED');
    });

    it('sản phẩm của shop khác → 404; shop bị đình chỉ → 409', async () => {
      const next = (await sellerSlots()).find((s) => !s.locked)!;
      const other = makeUser('Shop khác');
      await makeShop(t.prisma, other.id);
      const body = {
        startAt: next.startAt,
        productId,
        variants: [{ variantId: black.id, flashPrice: 800_000, quantity: 1 }],
      };
      await register(body, other).expect(404);
      await t.prisma.shop.update({ where: { id: shop.id }, data: { status: 'SUSPENDED' } });
      expect((await register(body).expect(409)).body.code).toBe('SHOP_NOT_ACTIVE');
    });
  });

  describe('Xem Flash Sale (FLS-03)', () => {
    it('khung sắp tới: danh sách khung có số sản phẩm, thẻ có giá Flash, trang sản phẩm báo sắp mở', async () => {
      const next = (await sellerSlots()).find((s) => !s.locked)!;
      await register({
        startAt: next.startAt,
        productId,
        variants: [
          { variantId: black.id, flashPrice: 800_000, quantity: 5 },
          { variantId: white.id, flashPrice: 1_700_000, quantity: 2 },
        ],
      }).expect(200);

      const slots = (await t.http().get(`${API}/flash-sales/slots`).expect(200)).body;
      expect(slots.find((s: { startAt: string }) => s.startAt === next.startAt)).toMatchObject({
        running: false,
        productCount: 1,
      });
      const list = await t
        .http()
        .get(`${API}/flash-sales`)
        .query({ startAt: next.startAt })
        .expect(200);
      expect(list.body.items).toEqual([
        expect.objectContaining({
          id: productId,
          flashSale: { flashPrice: 800_000, originalPrice: 1_000_000, quantity: 7, sold: 0 },
        }),
      ]);
      const detail = await t.http().get(`${API}/products/${productId}`).expect(200);
      expect(detail.body.flashSale).toMatchObject({
        startAt: next.startAt,
        running: false,
        perUserLimit: 2,
      });
      // Chưa tới giờ: thẻ sản phẩm chưa có giá Flash
      const cards = await t.http().get(`${API}/products`).query({ shopId: shop.id }).expect(200);
      expect(cards.body.items[0].flash).toBeNull();
    });
  });

  describe('Mua giá Flash (FLS-02)', () => {
    it('giỏ và đơn tính giá Flash, tăng số đã bán, ghi dòng đơn; thẻ và trang sản phẩm hiện giá Flash', async () => {
      const item = await running(black, { flashPrice: 800_000, quantity: 5 });
      const cards = await t.http().get(`${API}/products`).query({ shopId: shop.id }).expect(200);
      expect(cards.body.items[0].flash).toMatchObject({ price: 800_000 });

      await addToCart(black.id, 2);
      const cart = await t.http().get(`${API}/cart`).set(auth(buyer)).expect(200);
      expect(cart.body.shops[0].items[0]).toMatchObject({
        price: 800_000,
        originalPrice: 1_000_000,
        flash: { itemId: item.id, note: null },
      });
      expect(cart.body.selectedTotal).toBe(1_600_000);

      await t.prisma.cartItem.deleteMany();
      const { preview: p, orderId } = await buy(black.id, 2);
      expect(p.shops[0].items[0]).toMatchObject({ price: 800_000, lineTotal: 1_600_000 });
      expect(p.subtotal).toBe(1_600_000);
      const line = await t.prisma.orderItem.findFirstOrThrow({
        where: { shopOrder: { orderId } },
      });
      expect(line).toMatchObject({ price: 800_000, flashSaleItemId: item.id });
      expect(
        (await t.prisma.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } })).sold,
      ).toBe(2);
      const detail = await t.http().get(`${API}/products/${productId}`).expect(200);
      expect(detail.body.flashSale).toMatchObject({
        running: true,
        variants: [{ variantId: black.id, flashPrice: 800_000, remaining: 3 }],
      });
    });

    it('vượt giới hạn mỗi người (tính cả đơn trước) hoặc vượt suất: cả dòng giá thường, ghi lý do', async () => {
      await running(black, { flashPrice: 800_000, quantity: 3 });
      await buy(black.id, 1);
      // Đã mua 1, giới hạn 2: mua tiếp 2 thì cả dòng giá thường
      const over = await preview([await addToCart(black.id, 2)]).expect(201);
      expect(over.body.shops[0].items[0]).toMatchObject({
        price: 1_000_000,
        flash: { itemId: null, note: expect.stringContaining('tối đa 1') },
      });

      // Người khác: còn 2 suất, mua 3 thì giá thường
      const other = makeUser('Người Mua 2');
      const many = await preview([await addToCart(black.id, 3, other)], other).expect(201);
      expect(many.body.shops[0].items[0].price).toBe(1_000_000);
    });

    it('hai người tranh suất cuối: người đặt sau phải xem lại, không bán quá số suất', async () => {
      const item = await running(white, { flashPrice: 1_600_000, quantity: 1 });
      const other = makeUser('Người Mua 2');
      const a = await preview([await addToCart(white.id, 1)]).expect(201);
      const b = await preview([await addToCart(white.id, 1, other)], other).expect(201);
      expect(a.body.shops[0].items[0].price).toBe(1_600_000);
      expect(b.body.shops[0].items[0].price).toBe(1_600_000);

      await place(a.body.checkoutId).expect(201);
      const late = await place(b.body.checkoutId, other).expect(409);
      expect(late.body.code).toBe('CHECKOUT_CHANGED');
      expect(late.body.details.problems[0]).toContain('không còn giá Flash Sale');
      expect(
        (await t.prisma.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } })).sold,
      ).toBe(1);
    });

    it('nhiều người cùng đặt (tài liệu 20): đúng số suất, người hụt suất bị hủy cả giao dịch, tồn và lịch sử tồn khớp', async () => {
      const item = await running(black, { flashPrice: 800_000, quantity: 2 });
      const buyers = Array.from({ length: 6 }, (_, i) => makeUser(`Người Mua ${i + 1}`));
      const previews = [];
      for (const u of buyers) {
        const p = await preview([await addToCart(black.id, 1, u)], u).expect(201);
        expect(p.body.shops[0].items[0].price).toBe(800_000);
        previews.push({ u, checkoutId: p.body.checkoutId as string });
      }
      // Cả 6 người bấm đặt cùng lúc
      const results = await Promise.all(previews.map((p) => place(p.checkoutId, p.u)));
      const won = results.filter((r) => r.status === 201);
      const lost = results.filter((r) => r.status !== 201);
      expect(won).toHaveLength(2);
      expect(lost.every((r) => r.status === 409 && r.body.code === 'CHECKOUT_CHANGED')).toBe(true);

      expect(
        (await t.prisma.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } })).sold,
      ).toBe(2);
      expect(await t.prisma.order.count()).toBe(2);
      // COD: tồn trừ hẳn, lịch sử tồn và số đã bán ghi cùng câu giành tồn; người hụt suất không để lại gì
      expect(
        (await t.prisma.productVariant.findUniqueOrThrow({ where: { id: black.id } })).stock,
      ).toBe(8);
      const history = await t.prisma.stockHistory.findMany({
        where: { variantId: black.id, orderId: { not: null } },
        orderBy: { stockAfter: 'desc' },
      });
      expect(history.map((h) => [h.change, h.stockAfter])).toEqual([
        [-1, 9],
        [-1, 8],
      ]);
      expect(history.every((h) => /^Bán đơn .+-1 \(COD\)$/.test(h.reason))).toBe(true);
      expect(
        (await t.prisma.product.findUniqueOrThrow({ where: { id: productId } })).soldCount,
      ).toBe(2);
    });

    it('hủy đơn con trả lại suất', async () => {
      const item = await running(black, { flashPrice: 800_000, quantity: 5 });
      const { orderId } = await buy(black.id, 2);
      // Đường hủy chung của mọi trường hợp (người mua, shop, hết hạn, admin)
      await t.prisma.$transaction((tx) =>
        t.app.get(OrderLifecycle).cancel(tx, orderId, 'ALL', SYSTEM, 'Hủy thử'),
      );
      expect(
        (await t.prisma.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } })).sold,
      ).toBe(0);
    });

    it('phòng theo dõi (tài liệu 20): đếm suất, đơn giá Flash, đơn giá thường; báo khớp; chỉ admin xem', async () => {
      await running(white, { flashPrice: 1_600_000, quantity: 1 });
      const other = makeUser('Người Mua 2');
      const { orderId } = await buy(white.id, 1);
      // Hết suất: người sau mua giá thường
      await buy(white.id, 1, other);
      const admin = makeUser('Quản Trị', ['SYSTEM']);
      const view = async () =>
        (await t.http().get(`${API}/admin/flash-sales/monitor`).set(auth(admin)).expect(200)).body;
      const v = await view();
      expect(v.slot.running).toBe(true);
      expect(v.items[0]).toMatchObject({ quantity: 1, sold: 1, activeLines: 1, normalOrders: 1 });
      expect(v.totals).toMatchObject({ quantity: 1, sold: 1, activeLines: 1, normalOrders: 1 });
      expect(v.consistent).toBe(true);
      // Hủy đơn giá Flash: suất trả lại, vẫn khớp
      await t.prisma.$transaction((tx) =>
        t.app.get(OrderLifecycle).cancel(tx, orderId, 'ALL', SYSTEM, 'Hủy thử'),
      );
      expect((await view()).items[0]).toMatchObject({ sold: 0, activeLines: 0 });
      expect((await view()).consistent).toBe(true);
      await t.http().get(`${API}/admin/flash-sales/monitor`).set(auth(buyer)).expect(403);
    });

    it('shop hạ giá bán xuống dưới giá Flash: bán giá bán, không trừ suất', async () => {
      const item = await running(black, { flashPrice: 800_000, quantity: 5 });
      await t.prisma.productVariant.update({ where: { id: black.id }, data: { price: 700_000 } });
      const { preview: p } = await buy(black.id, 1);
      expect(p.shops[0].items[0]).toMatchObject({ price: 700_000, flash: null });
      expect(
        (await t.prisma.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } })).sold,
      ).toBe(0);
    });
  });
});
