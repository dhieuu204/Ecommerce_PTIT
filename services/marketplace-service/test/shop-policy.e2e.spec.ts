import { randomUUID } from 'node:crypto';
import { ORDER_PLACED, SHOP_ORDER_DELIVERY_FAILED, type SanEvent } from '@san/shared';
import type { ProductVariant, Shop } from '../generated/prisma';
import { OrderLifecycle } from '../src/orders/order-lifecycle.service';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;
/** Phí ship cố định mặc định (chưa nối GHN): 30.000đ mỗi đơn con */
const FEE = 30_000;

describeDb('Shop tạm nghỉ (SHP-09) và tự miễn phí ship (SHP-10)', () => {
  let t: TestApp;
  let buyer: User;
  let seller: User;
  let shopA: Shop;
  let shopB: Shop;
  /** Áo (shop A) 200.000đ, tai nghe (shop B) 100.000đ */
  let shirt: ProductVariant;
  let earbuds: ProductVariant;

  beforeAll(async () => {
    t = await createTestApp();
    await t.app.listen(0);
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    buyer = makeUser('Người Mua');
    seller = makeUser('Chủ Shop A');
    shopA = await makeShop(t.prisma, seller.id, { name: 'Shop A' });
    shopB = await makeShop(t.prisma, makeUser().id, { name: 'Shop B' });
    shirt = (await makeProduct(t.prisma, shopA.id, { variants: [{ price: 200_000, stock: 5 }] }))
      .variants[0]!;
    earbuds = (await makeProduct(t.prisma, shopB.id, { variants: [{ price: 100_000, stock: 5 }] }))
      .variants[0]!;
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const addRaw = (variantId: string) =>
    t.http().post(`${API}/cart/items`).set(auth(buyer)).send({ variantId, quantity: 1 });
  const add = async (variantId: string) => {
    const res = await addRaw(variantId);
    expect(res.status).toBe(201);
    return res.body.itemId as string;
  };
  const settings = (body: object, u = seller) =>
    t.http().patch(`${API}/shops/me`).set(auth(u)).send(body);
  const preview = async (body: object = {}) =>
    t
      .http()
      .post(`${API}/checkout/preview`)
      .set(auth(buyer))
      .send({ itemIds: [await add(shirt.id), await add(earbuds.id)], ...body })
      .expect(201);
  const place = (checkoutId: string) =>
    t.http().post(`${API}/orders`).set(auth(buyer)).send({ checkoutId });
  const shipVoucher = (value: number) =>
    t.prisma.voucher.create({
      data: {
        shopId: null,
        code: `FS${Math.floor(Math.random() * 1e6)}`,
        name: 'Miễn phí vận chuyển',
        discountType: 'SHIPPING',
        value,
        minOrder: 0,
        quantity: 10,
        perUserLimit: 5,
        startAt: new Date(Date.now() - 3_600_000),
        endAt: new Date(Date.now() + 86_400_000),
        createdBy: randomUUID(),
        // Lưu sẵn trong kho của người mua để checkout tự áp (VCH-05)
        saves: { create: { userId: buyer.id } },
      },
    });
  const cart = async () =>
    (await t.http().get(`${API}/cart`).set(auth(buyer)).expect(200)).body as {
      selectedTotal: number;
      shops: Array<{
        shop: { name: string; vacation: object | null; freeShip: object | null };
        items: Array<{ state: string }>;
      }>;
    };

  describe('tạm nghỉ', () => {
    it('bật: trang sản phẩm, trang shop báo nghỉ; không thêm giỏ, không đặt được; tắt thì bán lại', async () => {
      const item = await add(shirt.id);
      const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
      const on = await settings({
        onVacation: true,
        vacationNote: '  Nghỉ Tết ',
        vacationUntil: until,
      }).expect(200);
      expect(on.body.shop).toMatchObject({
        onVacation: true,
        vacationActive: true,
        vacationNote: 'Nghỉ Tết',
        vacationUntil: until,
      });
      const vacation = { note: 'Nghỉ Tết', until };
      const product = await t.http().get(`${API}/products/${shirt.productId}`).expect(200);
      expect(product.body.shop.vacation).toEqual(vacation);
      const shop = await t.http().get(`${API}/shops/${shopA.id}`).expect(200);
      expect(shop.body.vacation).toEqual(vacation);

      const blocked = await addRaw(shirt.id);
      expect([blocked.status, blocked.body.code]).toEqual([409, 'SHOP_ON_VACATION']);
      const c = await cart();
      expect(c.shops[0]).toMatchObject({
        shop: { vacation },
        items: [{ state: 'SHOP_ON_VACATION' }],
      });
      expect(c.selectedTotal).toBe(0);
      const p = await t
        .http()
        .post(`${API}/checkout/preview`)
        .set(auth(buyer))
        .send({ itemIds: [item] })
        .expect(201);
      expect(p.body).toMatchObject({ canPlace: false });
      expect(p.body.problems[0].message).toContain('tạm nghỉ');

      await settings({ onVacation: false }).expect(200);
      expect(
        (await t.prisma.shop.findUniqueOrThrow({ where: { id: shopA.id } })).vacationUntil,
      ).toBeNull();
      await addRaw(shirt.id).expect(201);
      expect(await t.prisma.auditLog.count({ where: { action: 'UPDATE_SHOP' } })).toBe(2);
    });

    it('nghỉ giữa lúc xem trước và đặt: chặn đặt; shop khác vẫn bán; quá ngày mở lại tự bán', async () => {
      const p = await preview();
      await settings({ onVacation: true }).expect(200);
      const res = await place(p.body.checkoutId);
      expect([res.status, res.body.code]).toEqual([409, 'CHECKOUT_CHANGED']);
      expect(res.body.details.problems[0]).toContain('tạm nghỉ');
      await addRaw(earbuds.id).expect(201);

      await t.prisma.shop.update({
        where: { id: shopA.id },
        data: { vacationUntil: new Date(Date.now() - 1000) },
      });
      await addRaw(shirt.id).expect(201);
      const mine = await t.http().get(`${API}/shops/me`).set(auth(seller)).expect(200);
      expect(mine.body.shop).toMatchObject({ onVacation: true, vacationActive: false });
    });

    it('ngày mở lại phải ở tương lai; lời nhắn tối đa 300 ký tự; người khác không đổi được', async () => {
      const past = await settings({ onVacation: true, vacationUntil: '2020-01-01T00:00:00Z' });
      expect(past.status).toBe(400);
      expect(past.body.details.fields).toHaveProperty('vacationUntil');
      await settings({ vacationNote: 'x'.repeat(301) }).expect(400);
      await settings({ vacationUntil: 'ngày mai' }).expect(400);
      await settings({ onVacation: true }, buyer).expect(404);
    });
  });

  describe('tự miễn phí ship', () => {
    it('đơn đạt mức: shop chịu tới mức tối đa, mã sàn áp phần phí còn lại, sự kiện gửi cho payment', async () => {
      await settings({ freeShipMinOrder: 150_000, freeShipMax: 20_000 }).expect(200);
      const v = await shipVoucher(40_000);
      const p = await preview();
      // Shop A chịu 20.000 (còn 10.000), shop B không bật (còn 30.000): mã sàn 40.000 phủ hết
      expect(p.body).toMatchObject({
        shippingFee: 2 * FEE,
        shopShippingDiscount: 20_000,
        shippingDiscount: 40_000,
        total: 300_000,
      });
      const byName = (n: string) =>
        p.body.shops.find((s: { shop: { name: string } }) => s.shop.name === n);
      expect(byName('Shop A')).toMatchObject({
        shopShippingDiscount: 20_000,
        shippingDiscount: 10_000,
        freeShip: { minOrder: 150_000, max: 20_000 },
        total: 200_000,
      });
      expect(byName('Shop B')).toMatchObject({
        shopShippingDiscount: 0,
        shippingDiscount: 30_000,
        freeShip: null,
        total: 100_000,
      });

      const placed = await place(p.body.checkoutId).expect(201);
      const order = await t.prisma.order.findUniqueOrThrow({
        where: { id: placed.body.orderId },
        include: { shopOrders: { orderBy: { subtotal: 'desc' } } },
      });
      expect(order).toMatchObject({ total: 300_000, shippingVoucherCode: v.code });
      expect(order.shopOrders[0]).toMatchObject({
        shopShippingDiscount: 20_000,
        shippingDiscount: 10_000,
        total: 200_000,
      });
      const [event] = await t.prisma.outboxEvent.findMany({ where: { type: ORDER_PLACED } });
      const payload = (event!.payload as unknown as SanEvent).payload as {
        shopOrders: Array<{ shopName: string; shopShippingDiscount: number }>;
      };
      expect(payload.shopOrders.map((s) => s.shopShippingDiscount).sort()).toEqual([0, 20_000]);
      const view = await t.http().get(`${API}/orders/${order.id}`).set(auth(buyer)).expect(200);
      expect(view.body.shopShippingDiscount).toBe(20_000);
    });

    it('chưa đạt mức (tính sau voucher shop) thì không miễn; không quá tiền hàng', async () => {
      await settings({ freeShipMinOrder: 200_000 }).expect(200);
      expect((await preview()).body.shopShippingDiscount).toBe(FEE);
      await t.prisma.cartItem.deleteMany();
      await t.prisma.voucher.create({
        data: {
          shopId: shopA.id,
          code: 'GIAM10K',
          name: 'Giảm 10K',
          discountType: 'AMOUNT',
          value: 10_000,
          quantity: 10,
          startAt: new Date(Date.now() - 3_600_000),
          endAt: new Date(Date.now() + 86_400_000),
          createdBy: randomUUID(),
          saves: { create: { userId: buyer.id } },
        },
      });
      expect((await preview()).body.shopShippingDiscount).toBe(0);

      await t.prisma.cartItem.deleteMany();
      await t.prisma.voucher.deleteMany();
      await settings({ freeShipMinOrder: 0 }).expect(200);
      await t.prisma.productVariant.update({ where: { id: shirt.id }, data: { price: 5_000 } });
      const small = await preview();
      expect(small.body.shopShippingDiscount).toBe(5_000);
    });

    it('shop đổi mức giữa lúc xem trước và đặt: bắt xem lại; tắt thì xóa cả mức tối đa', async () => {
      await settings({ freeShipMinOrder: 0, freeShipMax: 15_000 }).expect(200);
      const p = await preview();
      expect((await cart()).shops.map((s) => s.shop.freeShip)).toContainEqual({
        minOrder: 0,
        max: 15_000,
      });
      const off = await settings({ freeShipMinOrder: null }).expect(200);
      expect(off.body.shop).toMatchObject({ freeShipMinOrder: null, freeShipMax: null });
      const res = await place(p.body.checkoutId);
      expect([res.status, res.body.code]).toEqual([409, 'CHECKOUT_CHANGED']);
      for (const body of [
        { freeShipMinOrder: -1 },
        { freeShipMax: 10 },
        { freeShipMinOrder: 1.5 },
      ]) {
        await settings(body).expect(400);
      }
    });

    it('giao thất bại: hoàn đúng tiền hàng, không hoàn phần phí ship người mua chưa trả', async () => {
      await settings({ freeShipMinOrder: 0, freeShipMax: 20_000 }).expect(200);
      const p = await preview();
      const placed = await place(p.body.checkoutId).expect(201);
      await t.prisma.order.update({
        where: { id: placed.body.orderId },
        data: { paymentStatus: 'PAID', paidAt: new Date() },
      });
      const so = await t.prisma.shopOrder.update({
        where: {
          id: (
            await t.prisma.shopOrder.findFirstOrThrow({
              where: { orderId: placed.body.orderId, shopId: shopA.id },
            })
          ).id,
        },
        data: { status: 'SHIPPING' },
      });
      expect(so.total).toBe(200_000 + FEE - 20_000);
      await t.prisma.$transaction((tx) =>
        t.app.get(OrderLifecycle).onReturning(tx, so, new Date()),
      );
      const [event] = await t.prisma.outboxEvent.findMany({
        where: { type: SHOP_ORDER_DELIVERY_FAILED },
      });
      expect((event!.payload as unknown as SanEvent).payload).toMatchObject({
        refundAmount: 200_000,
      });
    });
  });
});
