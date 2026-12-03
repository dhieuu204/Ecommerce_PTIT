import { randomUUID } from 'node:crypto';
import { BuyerProfileEvents } from '../src/buyer-profiles/buyer-profiles';
import type { ProductVariant, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';
import { resetRealtime } from './rt-fixtures';
import { unzip } from './xlsx-helper';

type User = ReturnType<typeof makeUser>;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(100),
]);
const HOUR = 3_600_000;

describeDb('Công cụ người mua (đợt 5: ACC-06, VCH-05, ORD-06..08)', () => {
  let t: TestApp;
  let buyer: User;
  let seller: User;
  let shop: Shop;
  /** Điện thoại 1.000.000đ, tồn 5 */
  let phone: ProductVariant;
  /** Ốp lưng 100.000đ, tồn 2 */
  let caseV: ProductVariant;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    await resetRealtime(t.prisma);
    buyer = makeUser('Người Mua');
    seller = makeUser('Chủ Shop');
    shop = await makeShop(t.prisma, seller.id, { name: 'Táo Xanh Mobile' });
    phone = (
      await makeProduct(t.prisma, shop.id, {
        name: 'Điện thoại Galaxy A55',
        variants: [{ price: 1_000_000, stock: 5 }],
      })
    ).variants[0]!;
    caseV = (
      await makeProduct(t.prisma, shop.id, {
        name: 'Ốp lưng chống sốc',
        variants: [{ price: 100_000, stock: 2 }],
      })
    ).variants[0]!;
  });

  const auth = (u: User = buyer) => ({ Authorization: `Bearer ${u.token}` });
  const voucher = (
    code: string,
    data: Partial<{
      shopId: string | null;
      value: number;
      quantity: number;
      usedCount: number;
      perUserLimit: number;
      startAt: Date;
      endAt: Date;
    }> = {},
  ) =>
    t.prisma.voucher.create({
      data: {
        shopId: data.shopId === undefined ? null : data.shopId,
        code,
        name: `Mã ${code}`,
        discountType: 'AMOUNT',
        value: data.value ?? 20_000,
        quantity: data.quantity ?? 10,
        usedCount: data.usedCount ?? 0,
        perUserLimit: data.perUserLimit ?? 1,
        startAt: data.startAt ?? new Date(Date.now() - HOUR),
        endAt: data.endAt ?? new Date(Date.now() + 24 * HOUR),
        createdBy: randomUUID(),
      },
    });
  async function addToCart(variantId: string, quantity = 1, u: User = buyer) {
    const res = await t
      .http()
      .post(`${API}/cart/items`)
      .set(auth(u))
      .send({ variantId, quantity })
      .expect(201);
    return res.body.itemId as string;
  }
  const preview = (body: object, u: User = buyer) =>
    t.http().post(`${API}/checkout/preview`).set(auth(u)).send(body);
  const saveCode = (code: string, u: User = buyer) =>
    t.http().post(`${API}/me/vouchers`).set(auth(u)).send({ code });
  const wallet = (tab = 'USABLE', u: User = buyer) =>
    t.http().get(`${API}/me/vouchers`).query({ tab }).set(auth(u)).expect(200);
  /** Đặt đơn từ giỏ (một shop), trả mã đơn tổng và đơn con */
  async function placeOrder(body: object = {}, notes?: object[]) {
    const item = await addToCart(phone.id, 1);
    const p = await preview({ itemIds: [item], ...body }).expect(201);
    const res = await t
      .http()
      .post(`${API}/orders`)
      .set(auth())
      .send({ checkoutId: p.body.checkoutId, notes })
      .expect(201);
    const so = await t.prisma.shopOrder.findFirstOrThrow({ where: { orderId: res.body.orderId } });
    return { orderId: res.body.orderId as string, shopOrderId: so.id, code: res.body.code };
  }

  describe('kho voucher (VCH-05)', () => {
    it('chưa lưu: checkout không tự áp, hiện saved=false; lưu rồi thì tự áp', async () => {
      await voucher('SAN20K');
      const item = await addToCart(phone.id);
      const before = await preview({ itemIds: [item] }).expect(201);
      expect(before.body.platformVoucher).toBeNull();
      expect(before.body.platformVouchers).toEqual([
        expect.objectContaining({ code: 'SAN20K', eligible: true, saved: false }),
      ]);

      // Lưu bằng chữ thường, bấm 2 lần không lỗi
      const saved = await saveCode(' san20k ').expect(200);
      expect(saved.body).toMatchObject({
        code: 'SAN20K',
        state: 'RUNNING',
        shop: null,
        usedByMe: 0,
      });
      await saveCode('SAN20K').expect(200);
      expect(await t.prisma.savedVoucher.count()).toBe(1);

      const after = await preview({ itemIds: [item] }).expect(201);
      expect(after.body.platformVoucher).toMatchObject({ code: 'SAN20K', discount: 20_000 });
      expect(after.body.platformVouchers[0].saved).toBe(true);
    });

    it('gõ mã ở checkout thì tự lưu vào kho (cả mã voucher shop)', async () => {
      await voucher('SHOP15K', { shopId: shop.id, value: 15_000 });
      await voucher('SAN10K', { value: 10_000 });
      const item = await addToCart(phone.id);
      const res = await preview({
        itemIds: [item],
        shopVouchers: [{ shopId: shop.id, code: 'shop15k' }],
        platformVoucherCode: 'SAN10K',
      }).expect(201);
      expect(res.body.shops[0].shopVoucher.code).toBe('SHOP15K');
      expect(res.body.shops[0].vouchers[0].saved).toBe(true);
      const ids = await t.http().get(`${API}/me/vouchers/ids`).set(auth()).expect(200);
      expect(ids.body.ids).toHaveLength(2);
      // Mã không tồn tại thì không lưu gì, checkout báo lỗi của mã
      const bad = await preview({ itemIds: [item], platformVoucherCode: 'KHONGCO' }).expect(201);
      expect(bad.body.voucherErrors[0]).toMatchObject({ code: 'KHONGCO' });
      expect(await t.prisma.savedVoucher.count()).toBe(2);
    });

    it('báo lỗi: mã không có, đã kết thúc, đã hết lượt', async () => {
      await voucher('HETHAN', { startAt: new Date(Date.now() - 2 * HOUR), endAt: new Date() });
      await voucher('HETLUOT', { quantity: 1, usedCount: 1 });
      const missing = await saveCode('KHONGCO').expect(404);
      expect(missing.body.code).toBe('VOUCHER_NOT_FOUND');
      expect((await saveCode('HETHAN').expect(409)).body.code).toBe('VOUCHER_ENDED');
      expect((await saveCode('HETLUOT').expect(409)).body.code).toBe('VOUCHER_SOLD_OUT');
      await t.http().post(`${API}/me/vouchers`).send({ code: 'HETHAN' }).expect(401);
    });

    it('chia tab: còn dùng (gồm sắp diễn ra, sắp hết hạn trước), đã dùng, hết hiệu lực; bỏ khỏi kho', async () => {
      await voucher('DAIHAN', { endAt: new Date(Date.now() + 72 * HOUR) });
      await voucher('SAPHET', { endAt: new Date(Date.now() + 2 * HOUR) });
      await voucher('SAPMO', {
        startAt: new Date(Date.now() + 24 * HOUR),
        endAt: new Date(Date.now() + 48 * HOUR),
      });
      const ending = await voucher('SAPKETTHUC');
      for (const c of ['DAIHAN', 'SAPHET', 'SAPMO', 'SAPKETTHUC']) await saveCode(c).expect(200);
      // Một mã hết hạn, một mã dùng hết lượt của mình
      await t.prisma.voucher.update({
        where: { id: ending.id },
        data: { endAt: new Date(Date.now() - 1000) },
      });
      await placeOrder({ platformVoucherCode: 'DAIHAN' });

      const usable = await wallet('USABLE');
      expect(usable.body.items.map((v: { code: string }) => v.code)).toEqual(['SAPHET', 'SAPMO']);
      expect(usable.body.items[1].state).toBe('UPCOMING');
      expect(usable.body.counts).toEqual({ USABLE: 2, USED: 1, EXPIRED: 1 });
      expect(usable.body.total).toBe(2);
      const used = await wallet('USED');
      expect(used.body.items).toEqual([expect.objectContaining({ code: 'DAIHAN', usedByMe: 1 })]);
      const expired = await wallet('EXPIRED');
      expect(expired.body.items.map((v: { code: string }) => v.code)).toEqual(['SAPKETTHUC']);

      // Mã đã hết hạn không nằm trong danh sách "đã lưu" để hiện nút
      const ids = await t.http().get(`${API}/me/vouchers/ids`).set(auth()).expect(200);
      expect(ids.body.ids).toHaveLength(3);
      const sapHet = usable.body.items[0].id as string;
      await t.http().delete(`${API}/me/vouchers/${sapHet}`).set(auth()).expect(204);
      await t.http().delete(`${API}/me/vouchers/${sapHet}`).set(auth()).expect(204);
      expect((await wallet('USABLE')).body.counts.USABLE).toBe(1);
      // Người khác không thấy kho của mình
      expect((await wallet('USABLE', makeUser())).body.total).toBe(0);
    });

    it('voucher chưa bắt đầu bị shop xóa thì cũng biến khỏi kho', async () => {
      const v = await voucher('SAPCO', {
        shopId: shop.id,
        startAt: new Date(Date.now() + 24 * HOUR),
        endAt: new Date(Date.now() + 48 * HOUR),
      });
      await saveCode('SAPCO').expect(200);
      await t.http().delete(`${API}/shops/me/vouchers/${v.id}`).set(auth(seller)).expect(204);
      expect(await t.prisma.savedVoucher.count()).toBe(0);
    });
  });

  describe('lời nhắn cho shop (ORD-07)', () => {
    it('lưu theo shop, người mua và shop đều thấy, có trong file Excel', async () => {
      const { orderId, shopOrderId } = await placeOrder({}, [
        { shopId: shop.id, note: '  Giao giờ hành chính giúp mình  ' },
        { shopId: randomUUID(), note: 'Shop không có trong đơn' },
      ]);
      const mine = await t.http().get(`${API}/orders/${orderId}`).set(auth()).expect(200);
      expect(mine.body.shopOrders[0].buyerNote).toBe('Giao giờ hành chính giúp mình');
      const seen = await t
        .http()
        .get(`${API}/shops/me/orders/${shopOrderId}`)
        .set(auth(seller))
        .expect(200);
      expect(seen.body.buyerNote).toBe('Giao giờ hành chính giúp mình');
      const file = await t
        .http()
        .get(`${API}/shops/me/orders/export`)
        .set(auth(seller))
        .buffer(true)
        .parse((res, done) => {
          const parts: Buffer[] = [];
          res.on('data', (c: Buffer) => parts.push(c));
          res.on('end', () => done(null, Buffer.concat(parts)));
        })
        .expect(200);
      const sheet = unzip(file.body as Buffer)['xl/worksheets/sheet1.xml']!;
      expect(sheet).toContain('Lời nhắn của người mua');
      expect(sheet).toContain('Giao giờ hành chính giúp mình');
    });

    it('không nhắn thì để trống; quá 200 ký tự thì báo lỗi', async () => {
      const item = await addToCart(phone.id);
      const p = await preview({ itemIds: [item] }).expect(201);
      const long = await t
        .http()
        .post(`${API}/orders`)
        .set(auth())
        .send({
          checkoutId: p.body.checkoutId,
          notes: [{ shopId: shop.id, note: 'a'.repeat(201) }],
        })
        .expect(400);
      expect(long.body.code).toBe('VALIDATION_ERROR');
      const ok = await t
        .http()
        .post(`${API}/orders`)
        .set(auth())
        .send({ checkoutId: p.body.checkoutId, notes: [{ shopId: shop.id, note: '   ' }] })
        .expect(201);
      const so = await t.prisma.shopOrder.findFirstOrThrow({ where: { orderId: ok.body.orderId } });
      expect(so.buyerNote).toBeNull();
    });
  });

  describe('mua lại (ORD-06)', () => {
    it('thêm lại các món còn bán, không quá tồn; chỉ chọn sẵn các dòng vừa thêm', async () => {
      // Đơn cũ: 1 điện thoại + 2 ốp lưng; giỏ đang có sẵn 1 ốp lưng và 1 món khác
      const other = (
        await makeProduct(t.prisma, shop.id, { variants: [{ price: 50_000, stock: 9 }] })
      ).variants[0]!;
      const phoneLine = await addToCart(phone.id, 1);
      const caseLine = await addToCart(caseV.id, 2);
      const p = await preview({ itemIds: [phoneLine, caseLine] }).expect(201);
      const placed = await t
        .http()
        .post(`${API}/orders`)
        .set(auth())
        .send({ checkoutId: p.body.checkoutId })
        .expect(201);
      const so = await t.prisma.shopOrder.findFirstOrThrow({
        where: { orderId: placed.body.orderId },
      });
      const otherLine = await addToCart(other.id, 1);
      // Ốp lưng còn 0 (2 cái đang giữ cho đơn), điện thoại còn 4 nhưng ngừng bán
      await t.prisma.productVariant.update({ where: { id: phone.id }, data: { active: false } });
      const none = await t
        .http()
        .post(`${API}/cart/reorder`)
        .set(auth())
        .send({ shopOrderId: so.id })
        .expect(200);
      expect(none.body.itemIds).toEqual([]);
      expect(none.body.notices.map((n: { message: string }) => n.message).sort()).toEqual([
        'Sản phẩm không còn bán.',
        'Đã hết hàng.',
      ]);

      // Bán lại điện thoại, nhập thêm 1 ốp lưng: điện thoại đủ, ốp lưng chỉ thêm được 1
      await t.prisma.productVariant.update({ where: { id: phone.id }, data: { active: true } });
      await t.prisma.productVariant.update({ where: { id: caseV.id }, data: { stock: 3 } });
      const res = await t
        .http()
        .post(`${API}/cart/reorder`)
        .set(auth())
        .send({ shopOrderId: so.id })
        .expect(200);
      expect(res.body.itemIds).toHaveLength(2);
      expect(res.body.notices).toEqual([
        expect.objectContaining({ message: 'Chỉ còn 1 sản phẩm nên đã thêm 1.' }),
      ]);
      expect(res.body.count).toBe(3);
      const cart = await t.http().get(`${API}/cart`).set(auth()).expect(200);
      const lines = cart.body.shops.flatMap(
        (s: {
          items: Array<{ id: string; variantId: string; quantity: number; selected: boolean }>;
        }) => s.items,
      );
      const byVariant = new Map(lines.map((l: { variantId: string }) => [l.variantId, l]));
      expect(byVariant.get(phone.id)).toMatchObject({ quantity: 1, selected: true });
      expect(byVariant.get(caseV.id)).toMatchObject({ quantity: 1, selected: true });
      expect(byVariant.get(other.id)).toMatchObject({ id: otherLine, selected: false });

      // Đơn của người khác → 404
      await t
        .http()
        .post(`${API}/cart/reorder`)
        .set(auth(makeUser()))
        .send({ shopOrderId: so.id })
        .expect(404);
    });
  });

  describe('tìm đơn của người mua (ORD-08)', () => {
    it('theo mã đơn, tên shop, tên sản phẩm (không dấu cũng được); không lẫn đơn người khác', async () => {
      const { code } = await placeOrder();
      const find = (q: string, u: User = buyer) =>
        t.http().get(`${API}/orders`).query({ q }).set(auth(u)).expect(200);
      expect((await find(code.slice(0, 8))).body.total).toBe(1);
      expect((await find(`${code}-1`)).body.total).toBe(1);
      expect((await find('tao xanh')).body.total).toBe(1);
      expect((await find('galaxy a55')).body.total).toBe(1);
      expect((await find('Điện thoại')).body.total).toBe(1);
      expect((await find('dien thoai')).body.total).toBe(1);
      expect((await find('tai nghe')).body.total).toBe(0);
      // Ký tự đặc biệt của LIKE không làm khớp tất cả
      expect((await find('%')).body.total).toBe(0);
      expect((await find('galaxy', makeUser())).body.total).toBe(0);
      // Kết hợp với tab
      const tab = await t
        .http()
        .get(`${API}/orders`)
        .query({ q: 'galaxy', tab: 'COMPLETED' })
        .set(auth())
        .expect(200);
      expect(tab.body.total).toBe(0);
    });
  });

  describe('người bán tìm đơn (UX-12)', () => {
    it('theo mã đơn, tên người mua, tên sản phẩm (không dấu cũng được); không lẫn đơn shop khác', async () => {
      const { code } = await placeOrder();
      const find = (q: string, u: User = seller) =>
        t.http().get(`${API}/shops/me/orders`).query({ q }).set(auth(u)).expect(200);
      expect((await find(code.slice(0, 8))).body.total).toBe(1);
      expect((await find(`${code}-1`)).body.total).toBe(1);
      expect((await find('nguoi mua')).body.total).toBe(1);
      expect((await find('Galaxy A55')).body.total).toBe(1);
      expect((await find('tai nghe')).body.total).toBe(0);
      expect((await find('%')).body.total).toBe(0);
      // Shop khác không thấy
      const other = makeUser('Shop Khác');
      await makeShop(t.prisma, other.id, { name: 'Shop Khác' });
      expect((await find('nguoi mua', other)).body.total).toBe(0);
    });
  });

  describe('ảnh đại diện (ACC-06)', () => {
    it('tải ảnh vào thư mục của chính mình', async () => {
      const res = await t
        .http()
        .post(`${API}/uploads/avatar`)
        .set(auth())
        .attach('file', PNG, 'a.png')
        .expect(201);
      expect(res.body.url).toMatch(
        new RegExp(`^http://localhost:9000/san-public/avatars/${buyer.id}/[0-9a-f-]{36}\\.png$`),
      );
      await t.http().post(`${API}/uploads/avatar`).attach('file', PNG, 'a.png').expect(401);
    });

    it('nhận sự kiện hồ sơ: bản cũ tới sau bị bỏ; đánh giá và chat hiện ảnh, chat hiện tên mới', async () => {
      const events = t.app.get(BuyerProfileEvents);
      const apply = (version: number, fullName: string, avatarUrl: string | null) =>
        t.prisma.$transaction((tx) =>
          events.apply({ userId: buyer.id, fullName, avatarUrl, version }, tx),
        );
      const url = `http://localhost:9000/san-public/avatars/${buyer.id}/${randomUUID()}.png`;
      await apply(2000, 'Tên Mới', url);
      await apply(1000, 'Tên Cũ', null);
      await apply(2000, 'Lặp lại', null);
      expect(
        await t.prisma.buyerProfile.findUniqueOrThrow({ where: { userId: buyer.id } }),
      ).toMatchObject({
        name: 'Tên Mới',
        avatarUrl: url,
      });

      // Đánh giá: ảnh hiện tại, tên che giữ như lúc đánh giá
      const { shopOrderId } = await placeOrder();
      const item = await t.prisma.orderItem.findFirstOrThrow({ where: { shopOrderId } });
      await t.prisma.review.create({
        data: {
          orderItemId: item.id,
          shopOrderId,
          productId: item.productId,
          shopId: shop.id,
          buyerId: buyer.id,
          buyerName: 'Người Mua',
          variantName: '',
          rating: 5,
          content: 'Máy đẹp',
        },
      });
      const reviews = await t.http().get(`${API}/products/${item.productId}/reviews`).expect(200);
      expect(reviews.body.items[0]).toMatchObject({ buyerName: 'N***a', buyerAvatar: url });
      const sellerReviews = await t
        .http()
        .get(`${API}/shops/me/reviews`)
        .set(auth(seller))
        .expect(200);
      expect(sellerReviews.body.items[0].buyerAvatar).toBe(url);

      // Chat: shop thấy tên và ảnh hiện tại của người mua
      const conv = await t
        .http()
        .post(`${API}/conversations`)
        .set(auth())
        .send({ shopId: shop.id })
        .expect(200);
      expect(conv.body.buyer).toEqual({ id: buyer.id, name: 'Tên Mới', avatarUrl: url });
      // Người chưa từng đổi hồ sơ: tên lúc mở chat, không ảnh
      const stranger = makeUser('Khách Lạ');
      const other = await t
        .http()
        .post(`${API}/conversations`)
        .set(auth(stranger))
        .send({ shopId: shop.id })
        .expect(200);
      expect(other.body.buyer).toEqual({ id: stranger.id, name: 'Khách Lạ', avatarUrl: null });
    });
  });
});
