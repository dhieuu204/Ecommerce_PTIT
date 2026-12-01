import { randomUUID } from 'node:crypto';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';
import type { Product, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';
import { makeShopOrder, resetRealtime } from './rt-fixtures';
import { unzip } from './xlsx-helper';

type User = ReturnType<typeof makeUser>;

describeDb(
  'Công cụ người bán: thao tác hàng loạt, xuất Excel, chat tự động (SHP-11, SHP-12)',
  () => {
    let t: TestApp;
    let seller: User;
    let buyer: User;
    let shop: Shop;
    let products: Product[];
    let foreign: Product;

    beforeAll(async () => {
      t = await createTestApp();
    });
    afterAll(() => t.app.close());
    beforeEach(async () => {
      await resetDb(t.prisma);
      await resetRealtime(t.prisma);
      seller = makeUser('Chủ Shop');
      buyer = makeUser('Người Mua');
      shop = await makeShop(t.prisma, seller.id, { name: 'Shop A' });
      const shopB = await makeShop(t.prisma, makeUser().id, { name: 'Shop B' });
      products = [];
      for (const [i, name] of ['Máy A', 'Máy B', 'Máy C'].entries()) {
        const { product } = await makeProduct(t.prisma, shop.id, {
          name,
          variants: [
            { price: 100_000 * (i + 1), originalPrice: 110_000 * (i + 1), stock: 5 },
            { option1Value: 'To', price: 200_000 * (i + 1), stock: 2 },
          ],
        });
        products.push(product);
      }
      foreign = (await makeProduct(t.prisma, shopB.id, { name: 'Máy lạ' })).product;
    });

    const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
    const bulk = (body: object, u = seller) =>
      t.http().post(`${API}/shops/me/products/bulk`).set(auth(u)).send(body);
    const ids = () => products.map((p) => p.id);
    const statuses = async () =>
      (
        await t.prisma.product.findMany({ where: { shopId: shop.id }, orderBy: { name: 'asc' } })
      ).map((p) => p.status);
    const download = (path: string, u = seller) =>
      t
        .http()
        .get(`${API}${path}`)
        .set(auth(u))
        .buffer(true)
        .parse((res, done) => {
          const parts: Buffer[] = [];
          res.on('data', (c: Buffer) => parts.push(c));
          res.on('end', () => done(null, Buffer.concat(parts)));
        });

    describe('sản phẩm', () => {
      it('ẩn, hiện nhiều sản phẩm; hàng bị sàn gỡ bỏ qua kèm lý do', async () => {
        await t.prisma.product.update({
          where: { id: products[2]!.id },
          data: { status: 'REMOVED' },
        });
        const res = await bulk({ ids: ids(), action: 'HIDE' }).expect(200);
        expect(res.body).toEqual({
          updated: 2,
          skipped: [{ id: products[2]!.id, name: 'Máy C', reason: 'Đã bị sàn gỡ' }],
        });
        expect(await statuses()).toEqual(['HIDDEN', 'HIDDEN', 'REMOVED']);
        await bulk({ ids: [products[0]!.id], action: 'SHOW' }).expect(200);
        expect(await statuses()).toEqual(['ACTIVE', 'HIDDEN', 'REMOVED']);
      });

      it('giảm giá theo %: làm tròn nghìn, bỏ giá gốc không còn lớn hơn, cập nhật khoảng giá', async () => {
        const res = await bulk({ ids: [products[0]!.id], action: 'PRICE', percent: 15 }).expect(
          200,
        );
        expect(res.body.updated).toBe(1);
        const p = await t.prisma.product.findUniqueOrThrow({
          where: { id: products[0]!.id },
          include: { variants: { orderBy: { price: 'asc' } } },
        });
        expect(p.variants.map((v) => [v.price, v.originalPrice])).toEqual([
          [115_000, null],
          [230_000, null],
        ]);
        expect([p.minPrice, p.maxPrice]).toEqual([115_000, 230_000]);

        await bulk({ ids: [products[1]!.id], action: 'PRICE', percent: -33 }).expect(200);
        const q = await t.prisma.productVariant.findMany({
          where: { productId: products[1]!.id },
          orderBy: { price: 'asc' },
        });
        // 200.000 × 67% = 134.000; giá gốc 220.000 vẫn lớn hơn nên giữ
        expect(q[0]).toMatchObject({ price: 134_000, originalPrice: 220_000 });

        await t.prisma.productVariant.updateMany({
          where: { productId: products[2]!.id },
          data: { price: 1_000 },
        });
        const low = await bulk({ ids: [products[2]!.id], action: 'PRICE', percent: -90 }).expect(
          200,
        );
        expect(low.body).toMatchObject({
          updated: 0,
          skipped: [{ reason: 'Giá mới ngoài khoảng cho phép' }],
        });
      });

      it('ghim và thêm vào nhóm; quá giới hạn thì không đổi gì', async () => {
        await bulk({ ids: ids(), action: 'PIN' }).expect(200);
        expect(await t.prisma.product.count({ where: { pinnedAt: { not: null } } })).toBe(3);
        await bulk({ ids: [products[0]!.id], action: 'UNPIN' }).expect(200);
        expect(await t.prisma.product.count({ where: { pinnedAt: { not: null } } })).toBe(2);

        const g = await t.prisma.shopGroup.create({
          data: { shopId: shop.id, name: 'Nhóm', productIds: [products[1]!.id] },
        });
        await bulk({ ids: ids(), action: 'ADD_TO_GROUP', groupId: g.id }).expect(200);
        expect(
          (await t.prisma.shopGroup.findUniqueOrThrow({ where: { id: g.id } })).productIds,
        ).toEqual([products[1]!.id, products[0]!.id, products[2]!.id]);
        await bulk({ ids: ids(), action: 'ADD_TO_GROUP', groupId: randomUUID() }).expect(400);
      });

      it('sản phẩm shop khác, tham số sai, người chưa có shop đều bị chặn', async () => {
        await bulk({ ids: [...ids(), foreign.id], action: 'HIDE' }).expect(404);
        expect(await statuses()).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE']);
        for (const body of [
          { ids: [], action: 'HIDE' },
          { ids: ids(), action: 'DELETE' },
          { ids: ids(), action: 'PRICE' },
          { ids: ids(), action: 'PRICE', percent: 0 },
          { ids: ids(), action: 'PRICE', percent: -95 },
          { ids: [products[0]!.id, products[0]!.id], action: 'HIDE' },
        ]) {
          await bulk(body).expect(400);
        }
        await bulk({ ids: ids(), action: 'HIDE' }, buyer).expect(409);
      });

      it('xuất Excel: mỗi phân loại một dòng, chỉ hàng của shop mình', async () => {
        const res = await download('/shops/me/products/export').expect(200);
        expect(res.headers['content-type']).toContain('spreadsheetml');
        expect(res.headers['content-disposition']).toContain('san-pham.xlsx');
        const sheet = unzip(res.body as Buffer)['xl/worksheets/sheet1.xml']!;
        expect(sheet.match(/<row /g)).toHaveLength(1 + 6);
        expect(sheet).toContain('Máy A');
        expect(sheet).not.toContain('Máy lạ');
        expect(sheet).toContain('<v>100000</v>');
        await download('/shops/me/products/export', buyer).expect(409);
      });
    });

    describe('đơn hàng', () => {
      const order = async (status: 'TO_CONFIRM' | 'CANCELLED' = 'TO_CONFIRM', shopId = shop.id) => {
        const productId = products[0]!.id;
        const variant = await t.prisma.productVariant.findFirstOrThrow({ where: { productId } });
        return makeShopOrder(t.prisma, {
          buyerId: buyer.id,
          shopId,
          productId,
          variantId: variant.id,
          status,
        });
      };

      it('xác nhận nhiều đơn: đơn lỗi trả kèm lý do, đơn khác vẫn xác nhận và tạo vận đơn', async () => {
        const a = await order();
        const b = await order();
        const c = await order('CANCELLED');
        const missing = randomUUID();
        const res = await t
          .http()
          .post(`${API}/shops/me/orders/bulk-confirm`)
          .set(auth(seller))
          .send({ ids: [a.id, c.id, b.id, missing] })
          .expect(200);
        expect(res.body.confirmed).toBe(2);
        expect(res.body.failed).toEqual([
          { id: c.id, code: c.code, reason: 'Đơn không còn ở trạng thái chờ xác nhận.' },
          { id: missing, code: '', reason: 'Không tìm thấy đơn.' },
        ]);
        const rows = await t.prisma.shopOrder.findMany({ where: { id: { in: [a.id, b.id] } } });
        expect(rows.map((r) => r.status)).toEqual(['CONFIRMED', 'CONFIRMED']);
        expect(await t.prisma.shipment.count()).toBe(2);
        await t
          .http()
          .post(`${API}/shops/me/orders/bulk-confirm`)
          .set(auth(seller))
          .send({ ids: [] })
          .expect(400);
      });

      it('xuất Excel theo khoảng ngày và trạng thái; không có đơn của shop khác', async () => {
        const a = await order();
        const b = await order('CANCELLED');
        const other = await makeShop(t.prisma, makeUser().id, { name: 'Shop C' });
        const c = await order('TO_CONFIRM', other.id);
        const sheet = async (query: string) =>
          unzip((await download(`/shops/me/orders/export${query}`).expect(200)).body as Buffer)[
            'xl/worksheets/sheet1.xml'
          ]!;
        const all = await sheet('');
        expect(all).toContain(a.code);
        expect(all).toContain(b.code);
        expect(all).not.toContain(c.code);
        expect(await sheet('?status=TO_CONFIRM')).not.toContain(b.code);
        expect((await sheet('?from=2020-01-01&to=2020-01-31')).match(/<row /g)).toHaveLength(1);
        await download('/shops/me/orders/export?from=2026-13-01').expect(400);
      });
    });

    describe('chat tự động', () => {
      const save = (body: object, u = seller) =>
        t.http().put(`${API}/shops/me/auto-reply`).set(auth(u)).send(body);
      const full = {
        welcome: ' Chào bạn ',
        away: null,
        faqs: [{ question: 'Shop ở đâu?', answer: 'Hà Nội' }],
      };
      const open = async () =>
        (
          await t
            .http()
            .post(`${API}/conversations`)
            .set(auth(buyer))
            .send({ shopId: shop.id })
            .expect(200)
        ).body as { id: string; shop: { faqs: string[] } };
      const say = (id: string, text: string, u = buyer, clientKey = randomUUID()) =>
        t
          .http()
          .post(`${API}/conversations/${id}/messages`)
          .set(auth(u))
          .send({ clientKey, type: 'TEXT', text })
          .expect(201);
      const messages = async (id: string, u = buyer) =>
        (await t.http().get(`${API}/conversations/${id}/messages`).set(auth(u)).expect(200)).body
          .items as Array<{ senderRole: string; text: string; auto: boolean; card: unknown }>;

      it('lưu và đọc lại; sai báo đúng ô; người chưa có shop không đặt được', async () => {
        const res = await save(full).expect(200);
        expect(res.body).toEqual({ ...full, welcome: 'Chào bạn' });
        const got = await t.http().get(`${API}/shops/me/auto-reply`).set(auth(seller)).expect(200);
        expect(got.body).toEqual(res.body);
        const dup = await save({
          faqs: [
            { question: 'A b', answer: 'x' },
            { question: 'a  B?', answer: 'y' },
          ],
        });
        expect(dup.body.details.fields).toHaveProperty(['faqs.1.question']);
        for (const body of [
          { faqs: [{ question: '', answer: 'x' }] },
          { faqs: [], away: { text: 'x', from: '25:00', to: '08:00' } },
          { faqs: [], away: { text: 'x', from: '08:00', to: '08:00' } },
          { faqs: [], welcome: 'x'.repeat(501) },
          {},
        ]) {
          await save(body).expect(400);
        }
        await save(full, buyer).expect(409);
      });

      it('chào lần đầu, trả lời câu hỏi thường gặp, gắn nhãn tự động, đúng thứ tự, đẩy realtime', async () => {
        await save(full).expect(200);
        const emit = jest.spyOn(t.app.get(RealtimeGateway), 'emitToUser');
        const conv = await open();
        expect(conv.shop.faqs).toEqual(['Shop ở đâu?']);
        const key = randomUUID();
        await say(conv.id, 'Xin chào', buyer, key);
        expect(emit.mock.calls.filter((c) => c[1] === 'chat:message')).toHaveLength(4);
        emit.mockRestore();
        // Gửi lại cùng mã không tạo thêm tin tự động
        await say(conv.id, 'Xin chào', buyer, key);
        await say(conv.id, 'shop o dau');
        await say(conv.id, 'Cảm ơn');
        const list = await messages(conv.id);
        expect(list.map((m) => [m.senderRole, m.text, m.auto])).toEqual([
          ['BUYER', 'Xin chào', false],
          ['SHOP', 'Chào bạn', true],
          ['BUYER', 'shop o dau', false],
          ['SHOP', 'Hà Nội', true],
          ['BUYER', 'Cảm ơn', false],
        ]);
        expect(list.every((m) => m.card === null)).toBe(true);

        // Shop vẫn thấy tin chưa đọc và câu khách hỏi; người mua không bị thông báo vì tin tự động
        const row = await t.prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } });
        expect(row).toMatchObject({ shopUnread: 3, lastMessagePreview: 'Cảm ơn' });
        expect(await t.prisma.notification.count({ where: { userId: buyer.id } })).toBe(0);
        const mine = await t
          .http()
          .get(`${API}/conversations/${conv.id}`)
          .set(auth(seller))
          .expect(200);
        expect(mine.body.shop.faqs).toEqual([]);
      });

      it('shop tạm nghỉ: báo lời nhắn một lần; shop bị đình chỉ: không tự trả lời', async () => {
        await save({ faqs: [], welcome: 'Chào bạn' }).expect(200);
        await t.prisma.shop.update({
          where: { id: shop.id },
          data: { onVacation: true, vacationNote: 'Nghỉ tới 5/12' },
        });
        const conv = await open();
        await say(conv.id, 'Có ở đó không');
        await say(conv.id, 'Alo');
        expect((await messages(conv.id)).filter((m) => m.auto).map((m) => m.text)).toEqual([
          'Nghỉ tới 5/12',
        ]);
        await t.prisma.message.deleteMany();
        await t.prisma.shop.update({
          where: { id: shop.id },
          data: { onVacation: false, status: 'SUSPENDED' },
        });
        await say(conv.id, 'Chào');
        expect((await messages(conv.id)).some((m) => m.auto)).toBe(false);
      });

      it('chưa đặt gì thì không tự trả lời; tin của shop không kích hoạt', async () => {
        const conv = await open();
        await say(conv.id, 'Chào');
        await save(full).expect(200);
        await say(conv.id, 'Shop ở đâu?', seller);
        expect((await messages(conv.id)).some((m) => m.auto)).toBe(false);
      });
    });
  },
);
