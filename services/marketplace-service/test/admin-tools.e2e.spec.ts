import { randomUUID } from 'node:crypto';
import { ReviewModerationEvents } from '../src/reviews/review-moderation.events';
import { vnDate } from '../src/flash-sales/slots';
import type { Product, ProductVariant, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';
import { makeShopOrder, resetRealtime } from './rt-fixtures';

type User = ReturnType<typeof makeUser>;
const DAY = 86_400_000;
const HOUR = 3_600_000;

describeDb(
  'Công cụ quản trị (đợt 6: MOD-02, MOD-03, ADM-07, FLS-04, FLS-05, MSG-03, RPT-03)',
  () => {
    let t: TestApp;
    let moderator: User;
    let system: User;
    let buyer: User;
    let seller: User;
    let shop: Shop;
    let phone: { product: Product; variants: ProductVariant[] };

    beforeAll(async () => {
      t = await createTestApp();
    });
    afterAll(() => t.app.close());
    beforeEach(async () => {
      await resetDb(t.prisma);
      await resetRealtime(t.prisma);
      t.users.activeUserIds.mockReset();
      moderator = makeUser('Kiểm Duyệt', ['MODERATION']);
      system = makeUser('Hệ Thống', ['SYSTEM']);
      buyer = makeUser('Người Mua');
      seller = makeUser('Chủ Shop');
      shop = await makeShop(t.prisma, seller.id, { name: 'Táo Xanh Mobile' });
      phone = await makeProduct(t.prisma, shop.id, {
        name: 'Điện thoại Galaxy A55',
        variants: [{ price: 1_000_000, stock: 20 }],
      });
    });

    const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
    const get = (path: string, u: User, query: object = {}) =>
      t.http().get(`${API}${path}`).query(query).set(auth(u));

    // ===== Sản phẩm, đánh giá =====

    describe('quản lý sản phẩm (MOD-02)', () => {
      it('thấy cả hàng ẩn, hàng bị gỡ; tìm không dấu theo tên hàng, tên shop; đếm theo trạng thái', async () => {
        await makeProduct(t.prisma, shop.id, { name: 'Ốp lưng', status: 'HIDDEN' });
        const gone = await makeProduct(t.prisma, shop.id, { name: 'Hàng nhái', status: 'REMOVED' });
        await t.prisma.product.update({
          where: { id: gone.product.id },
          data: { removedReason: 'Hàng giả' },
        });
        await get('/admin/products', buyer).expect(403);
        const all = await get('/admin/products', moderator).expect(200);
        expect(all.body.counts).toEqual({ ACTIVE: 1, HIDDEN: 1, REMOVED: 1 });
        expect(all.body.total).toBe(3);
        const removed = await get('/admin/products', moderator, { status: 'REMOVED' }).expect(200);
        expect(removed.body.items).toEqual([
          expect.objectContaining({ name: 'Hàng nhái', removedReason: 'Hàng giả' }),
        ]);
        expect((await get('/admin/products', moderator, { q: 'galaxy a55' })).body.total).toBe(1);
        expect((await get('/admin/products', moderator, { q: 'dien thoai' })).body.total).toBe(1);
        expect((await get('/admin/products', moderator, { q: 'tao xanh' })).body.total).toBe(3);
        expect((await get('/admin/products', moderator, { q: '%' })).body.total).toBe(0);
        const detail = await get(`/admin/products/${gone.product.id}`, moderator).expect(200);
        expect(detail.body).toMatchObject({
          status: 'REMOVED',
          shop: { id: shop.id, ownerId: seller.id },
          variants: [expect.objectContaining({ active: true })],
        });
        await get(`/admin/products/${randomUUID()}`, moderator).expect(404);
      });
    });

    describe('quản lý đánh giá (MOD-03)', () => {
      const decided = (
        reviewId: string,
        action: 'REMOVE' | 'RESTORE',
        at: string,
        reason = 'Lời lẽ xúc phạm',
      ) =>
        t.prisma.$transaction((tx) =>
          t.app.get(ReviewModerationEvents).apply(
            {
              reviewId,
              productId: phone.product.id,
              shopId: shop.id,
              action,
              reason,
              decidedBy: { userId: moderator.id, name: moderator.name },
              decidedAt: at,
            },
            tx,
          ),
        );
      async function review(rating: number, content: string) {
        const so = await makeShopOrder(t.prisma, {
          buyerId: buyer.id,
          shopId: shop.id,
          productId: phone.product.id,
          variantId: phone.variants[0]!.id,
          status: 'COMPLETED',
        });
        await t.prisma.shopOrder.update({
          where: { id: so.id },
          data: { completedAt: new Date() },
        });
        const item = await t.prisma.orderItem.findFirstOrThrow({ where: { shopOrderId: so.id } });
        const res = await t
          .http()
          .post(`${API}/me/reviews`)
          .set(auth(buyer))
          .send({ orderItemId: item.id, rating, content })
          .expect(201);
        return res.body.id as string;
      }
      const rating = async () => {
        const p = await t.prisma.product.findUniqueOrThrow({ where: { id: phone.product.id } });
        const s = await t.prisma.shop.findUniqueOrThrow({ where: { id: shop.id } });
        return [p.ratingCount, p.ratingTotal, s.ratingCount, s.ratingTotal];
      };

      it('gỡ: không hiện công khai, trừ sao, báo người viết, không sửa được; khôi phục thì cộng lại', async () => {
        const good = await review(5, 'Máy rất đẹp');
        const bad = await review(1, 'Lời lẽ thô tục');
        expect(await rating()).toEqual([2, 6, 2, 6]);

        const list = await get('/admin/reviews', moderator, { q: 'tho tuc' }).expect(200);
        expect(list.body.items).toEqual([
          expect.objectContaining({
            id: bad,
            removed: false,
            buyer: expect.objectContaining({ id: buyer.id, name: 'Người Mua' }),
            shop: expect.objectContaining({ ownerId: seller.id }),
          }),
        ]);
        await decided(bad, 'REMOVE', '2026-12-02T01:00:00.000Z');
        expect(await rating()).toEqual([1, 5, 1, 5]);
        // Sự kiện cũ tới sau, hoặc tới trùng: bỏ qua
        await decided(bad, 'RESTORE', '2026-12-02T00:30:00.000Z');
        await decided(bad, 'REMOVE', '2026-12-02T01:00:00.000Z');
        expect(await rating()).toEqual([1, 5, 1, 5]);

        const pub = await t.http().get(`${API}/products/${phone.product.id}/reviews`).expect(200);
        expect(pub.body.items.map((r: { id: string }) => r.id)).toEqual([good]);
        expect(pub.body.summary.stars['1']).toBe(0);
        expect((await get('/shops/me/reviews', seller)).body.total).toBe(1);
        await t
          .http()
          .put(`${API}/shops/me/reviews/${bad}/reply`)
          .set(auth(seller))
          .send({ content: 'Cảm ơn bạn' })
          .expect(404);
        const mine = await get('/me/reviews', buyer, { state: 'DONE' }).expect(200);
        expect(mine.body.items.find((r: { id: string }) => r.id === bad)).toMatchObject({
          removedReason: 'Lời lẽ xúc phạm',
          canEdit: false,
        });
        const edit = await t
          .http()
          .put(`${API}/me/reviews/${bad}`)
          .set(auth(buyer))
          .send({ rating: 5, content: 'Sửa lại' })
          .expect(409);
        expect(edit.body.code).toBe('REVIEW_REMOVED');
        const note = await t.prisma.notification.findFirstOrThrow({
          where: { userId: buyer.id, type: 'REVIEW_REMOVED' },
        });
        expect(note.content).toContain('Lời lẽ xúc phạm');
        expect((await get('/admin/reviews', moderator, { removed: true })).body.total).toBe(1);

        await decided(bad, 'RESTORE', '2026-12-02T02:00:00.000Z');
        expect(await rating()).toEqual([2, 6, 2, 6]);
        expect((await get('/admin/reviews', moderator, { removed: true })).body.total).toBe(0);
      });
    });

    // ===== Danh sách lý do =====

    describe('danh sách lý do (ADM-07)', () => {
      const put = (group: string, items: object[], u: User = system) =>
        t.http().put(`${API}/admin/reasons/${group}`).set(auth(u)).send({ items });

      it('công khai chỉ có lý do của người mua, người bán; admin xem hết, chỉ SYSTEM sửa', async () => {
        const pub = (await t.http().get(`${API}/reasons`).expect(200)).body;
        expect(pub.RETURN).toHaveLength(6);
        expect(pub.SHOP_REJECT).toBeUndefined();
        await get('/admin/reasons', buyer).expect(403);
        const all = await get('/admin/reasons', moderator).expect(200);
        expect(all.body.lists.SHOP_REJECT).toHaveLength(5);
        expect(all.body.customized).toEqual([]);
        await put('SELLER_CANCEL', [{ label: 'Hết hàng' }], moderator).expect(403);
        await put('KHONG_CO', [{ label: 'Lý do' }]).expect(404);
      });

      it('thêm, sửa chữ, xếp lại, về mặc định; giữ mã của lý do cũ', async () => {
        const res = await put('SELLER_CANCEL', [
          { code: 'D2', label: 'Sai giá' },
          { label: 'Kho bị ngập' },
          { code: 'D1', label: 'Hết hàng' },
        ]).expect(200);
        const list = res.body.lists.SELLER_CANCEL as Array<{ code: string; label: string }>;
        expect(list.map((r) => r.label)).toEqual(['Sai giá', 'Kho bị ngập', 'Hết hàng']);
        expect(list[0]!.code).toBe('D2');
        expect(list[1]!.code).toMatch(/^R[0-9A-F]{12}$/);
        expect(res.body.customized).toEqual(['SELLER_CANCEL']);
        expect((await t.http().get(`${API}/reasons`)).body.SELLER_CANCEL).toHaveLength(3);
        expect(await t.prisma.auditLog.count({ where: { action: 'UPDATE_REASONS' } })).toBe(1);
        const back = await t
          .http()
          .delete(`${API}/admin/reasons/SELLER_CANCEL`)
          .set(auth(system))
          .expect(200);
        expect(back.body.lists.SELLER_CANCEL[0].label).toBe('Hết hàng');
        expect(back.body.customized).toEqual([]);
      });

      it('báo lỗi: trùng, trùng lựa chọn "Khác", rỗng, trả hàng thiếu loại lỗi', async () => {
        const dup = await put('SELLER_CANCEL', [{ label: 'Hết hàng' }, { label: 'hết HÀNG' }]);
        expect([dup.status, Object.keys(dup.body.details.fields)]).toEqual([
          400,
          ['items.1.label'],
        ]);
        await put('SELLER_CANCEL', [{ label: 'Khác' }]).expect(400);
        await put('SELLER_CANCEL', []).expect(400);
        const kind = await put('RETURN', [{ label: 'Thiếu phụ kiện' }]).expect(400);
        expect(kind.body.details.fields).toHaveProperty(['items.0.kind']);
      });

      it('hai admin sửa hai nhóm cùng lúc không ghi đè nhau', async () => {
        await Promise.all([
          put('SELLER_CANCEL', [{ label: 'Lý do A' }]),
          put('BUYER_CANCEL', [{ label: 'Lý do B' }]),
          put('REPORT', [{ label: 'Lý do C', hint: 'Giải thích' }]),
        ]);
        const all = await get('/admin/reasons', system).expect(200);
        expect([...all.body.customized].sort()).toEqual([
          'BUYER_CANCEL',
          'REPORT',
          'SELLER_CANCEL',
        ]);
        expect(all.body.lists.REPORT[0]).toMatchObject({ label: 'Lý do C', hint: 'Giải thích' });
      });
    });

    // ===== Flash Sale =====

    describe('khung giờ và gỡ hàng Flash Sale (FLS-04, FLS-05)', () => {
      /** 0h giờ Việt Nam của ngày sau `n` ngày */
      const day = (n: number) => vnDate(Date.now() + n * DAY);
      const at = (n: number, hour: number) =>
        new Date(`${day(n)}T${String(hour).padStart(2, '0')}:00:00+07:00`).toISOString();
      const setHours = (hours: number[], from: string, force = false, u: User = system) =>
        t.http().put(`${API}/admin/flash-sales/hours`).set(auth(u)).send({ hours, from, force });
      const register = (startAt: string) =>
        t
          .http()
          .put(`${API}/shops/me/flash-sales`)
          .set(auth(seller))
          .send({
            startAt,
            productId: phone.product.id,
            variants: [{ variantId: phone.variants[0]!.id, flashPrice: 800_000, quantity: 5 }],
          });
      const slots = async () =>
        (await t.http().get(`${API}/flash-sales/slots`).expect(200)).body as Array<{
          startAt: string;
          endAt: string;
        }>;

      it('đổi giờ áp từ ngày đã chọn; hôm nay giữ nguyên; bỏ được lần đổi đang chờ', async () => {
        const before = await get('/admin/flash-sales/hours', moderator).expect(200);
        expect(before.body).toMatchObject({ hours: [0, 9, 12, 15, 18, 21], next: null });
        await setHours([8, 20], day(1), false, moderator).expect(403);
        await setHours([8, 20], day(0)).expect(400);
        await setHours([8, 25], day(1)).expect(400);
        const res = await setHours([20, 8, 8], day(1)).expect(200);
        expect(res.body.next).toEqual({ from: day(1), hours: [8, 20] });
        expect(res.body.hours).toEqual([0, 9, 12, 15, 18, 21]);
        const list = await slots();
        expect(list.map((s) => s.startAt)).toEqual(
          expect.arrayContaining([at(1, 8), at(1, 20), at(2, 8)]),
        );
        expect(list.some((s) => s.startAt === at(1, 12))).toBe(false);
        // Các khung vẫn nối liền nhau: khung cuối hôm nay kéo tới 8h sáng mai
        for (let i = 1; i < list.length; i++) expect(list[i]!.startAt).toBe(list[i - 1]!.endAt);
        const cancelled = await t
          .http()
          .delete(`${API}/admin/flash-sales/hours/next`)
          .set(auth(system))
          .expect(200);
        expect(cancelled.body.next).toBeNull();
        expect((await slots()).some((s) => s.startAt === at(1, 12))).toBe(true);
      });

      it('có hàng ở khung bị bỏ: cảnh báo; xác nhận thì gỡ và báo shop; khung còn thì chỉnh giờ kết thúc', async () => {
        await register(at(2, 12)).expect(200);
        await register(at(2, 18)).expect(200);
        const warn = await setHours([9, 18], day(2)).expect(409);
        expect(warn.body.code).toBe('FLASH_SLOTS_IN_USE');
        expect(warn.body.details).toMatchObject({
          products: 1,
          shops: 1,
          slots: [{ startAt: at(2, 12), products: 1 }],
        });
        expect(await t.prisma.flashSaleItem.count()).toBe(2);
        await setHours([9, 18], day(2), true).expect(200);
        const left = await t.prisma.flashSaleItem.findMany();
        expect(left.map((i) => [i.startAt.toISOString(), i.endAt.toISOString()])).toEqual([
          [at(2, 18), at(3, 9)],
        ]);
        const note = await t.prisma.notification.findFirstOrThrow({
          where: { userId: seller.id, type: 'SHOP_FLASH_REMOVED' },
        });
        expect(note.content).toContain('12:00');
        const gone = await register(at(2, 12)).expect(400);
        expect(gone.body.details.fields).toHaveProperty('startAt');
      });

      it('gỡ khỏi khung đang chạy: hết giá Flash ngay, shop không đăng ký lại được; trả lại thì chạy tiếp', async () => {
        const running = (await slots())[0]!;
        const item = await t.prisma.flashSaleItem.create({
          data: {
            shopId: shop.id,
            productId: phone.product.id,
            variantId: phone.variants[0]!.id,
            startAt: new Date(running.startAt),
            endAt: new Date(running.endAt),
            flashPrice: 800_000,
            quantity: 5,
          },
        });
        const flashTotal = async () =>
          (await t.http().get(`${API}/flash-sales`).expect(200)).body.total as number;
        const price = async () => {
          await t
            .http()
            .post(`${API}/cart/items`)
            .set(auth(buyer))
            .send({ variantId: phone.variants[0]!.id, quantity: 1 });
          const cart = (await get('/cart', buyer).expect(200)).body;
          await t.prisma.cartItem.deleteMany();
          return cart.shops[0].items[0].price as number;
        };
        const moderate = (action: 'remove' | 'restore', u: User = moderator) =>
          t.http().post(`${API}/admin/flash-sales/${action}`).set(auth(u)).send({
            startAt: running.startAt,
            productId: phone.product.id,
            reason: 'Nâng giá trước khi giảm',
          });
        expect(await flashTotal()).toBe(1);
        expect(await price()).toBe(800_000);
        await moderate('remove', system).expect(403);
        const res = await moderate('remove').expect(200);
        expect(res.body[0]).toMatchObject({
          productId: phone.product.id,
          removedReason: 'Nâng giá trước khi giảm',
          shop: { id: shop.id },
        });
        expect((await moderate('remove').expect(409)).body.code).toBe('ALREADY_REMOVED');
        expect(await flashTotal()).toBe(0);
        expect(await price()).toBe(1_000_000);
        const mine = await get('/shops/me/flash-sales', seller, { startAt: running.startAt });
        expect(mine.body[0].removedReason).toBe('Nâng giá trước khi giảm');
        expect(
          await t.prisma.notification.count({
            where: { userId: seller.id, type: 'SHOP_FLASH_REMOVED' },
          }),
        ).toBe(1);
        await moderate('restore').expect(200);
        expect(await price()).toBe(800_000);
        // Khung sắp tới: gỡ rồi thì shop không đăng ký lại hay tự xóa được
        await t.prisma.flashSaleItem.delete({ where: { id: item.id } });
        await register(at(2, 12)).expect(200);
        await t
          .http()
          .post(`${API}/admin/flash-sales/remove`)
          .set(auth(moderator))
          .send({ startAt: at(2, 12), productId: phone.product.id, reason: 'Giá đăng ký nhầm' })
          .expect(200);
        expect((await register(at(2, 12)).expect(409)).body.code).toBe('FLASH_SALE_REMOVED');
        await t
          .http()
          .delete(`${API}/shops/me/flash-sales/${phone.product.id}`)
          .query({ startAt: at(2, 12) })
          .set(auth(seller))
          .expect(200);
        expect(await t.prisma.flashSaleItem.count()).toBe(1);
      });

      it('admin là chủ shop không tự gỡ được; sản phẩm không có trong khung thì 404', async () => {
        await register(at(1, 12)).expect(200);
        const owner = makeUser('Chủ Kiêm Admin', ['MODERATION']);
        await t.prisma.shop.update({ where: { id: shop.id }, data: { ownerId: owner.id } });
        const body = { startAt: at(1, 12), productId: phone.product.id, reason: 'Tự gỡ hàng mình' };
        const res = await t
          .http()
          .post(`${API}/admin/flash-sales/remove`)
          .set(auth(owner))
          .send(body)
          .expect(403);
        expect(res.body.code).toBe('SELF_MODERATION_FORBIDDEN');
        await t
          .http()
          .post(`${API}/admin/flash-sales/remove`)
          .set(auth(moderator))
          .send({ ...body, productId: randomUUID() })
          .expect(404);
      });
    });

    // ===== Thông báo gửi nhóm =====

    describe('thông báo gửi nhóm (MSG-03)', () => {
      const send = (body: object, key: string | null = randomUUID(), u: User = system) => {
        const req = t.http().post(`${API}/admin/announcements`).set(auth(u));
        if (key) req.set('Idempotency-Key', key);
        return req.send({
          audience: 'SELLERS',
          title: 'Phí sàn đổi từ 01/01',
          content: 'Từ 01/01/2027 phí sàn là 6%.',
          ...body,
        });
      };
      const inbox = async (u: User) => (await get('/me/notifications', u).expect(200)).body.items;

      it('gửi đúng nhóm, mỗi người một thông báo; bấm hai lần không gửi lại; đếm người đã đọc', async () => {
        const other = makeUser('Chủ Shop Hai');
        await makeShop(t.prisma, other.id);
        await makeShop(t.prisma, makeUser().id, { status: 'PENDING' });
        const size = await get('/admin/announcements/audience', system, { audience: 'SELLERS' });
        expect(size.body).toEqual({ count: 2 });
        const key = randomUUID();
        const first = await send({ link: '/kenh-nguoi-ban/tai-chinh' }, key).expect(201);
        expect(first.body).toMatchObject({ recipientCount: 2, readCount: 0, recalledAt: null });
        const again = await send({ link: '/kenh-nguoi-ban/tai-chinh' }, key).expect(201);
        expect(again.body.id).toBe(first.body.id);
        expect(await t.prisma.notification.count()).toBe(2);
        const [mine] = await inbox(seller);
        expect(mine).toMatchObject({
          type: 'ANNOUNCEMENT',
          title: 'Phí sàn đổi từ 01/01',
          link: '/kenh-nguoi-ban/tai-chinh',
          read: false,
        });
        expect(await inbox(buyer)).toEqual([]);
        await t
          .http()
          .post(`${API}/me/notifications/${mine.id}/read`)
          .set(auth(seller))
          .expect(200);
        const list = await get('/admin/announcements', system).expect(200);
        expect(list.body.items[0]).toMatchObject({ recipientCount: 2, readCount: 1 });
        // Người khác dùng lại mã của admin này
        const stolen = await send({}, key, makeUser('Hệ Thống Hai', ['SYSTEM'])).expect(409);
        expect(stolen.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
        expect(await t.prisma.auditLog.count({ where: { action: 'SEND_ANNOUNCEMENT' } })).toBe(1);
      });

      it('hai lần bấm cùng lúc chỉ gửi một lần', async () => {
        const key = randomUUID();
        const res = await Promise.all([send({}, key), send({}, key), send({}, key)]);
        expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
        expect(new Set(res.map((r) => r.body.id)).size).toBe(1);
        expect(await t.prisma.notification.count()).toBe(1);
      });

      it('mọi người dùng lấy từ user-service; người đã mua lấy từ đơn hàng', async () => {
        const ids = Array.from({ length: 2300 }, () => randomUUID());
        t.users.activeUserIds.mockResolvedValue(ids);
        const all = await send({ audience: 'ALL' }).expect(201);
        expect(all.body.recipientCount).toBe(2300);
        expect(t.users.activeUserIds).toHaveBeenCalledWith(expect.stringMatching(/^Bearer /));
        expect(await t.prisma.notification.count({ where: { announcementId: all.body.id } })).toBe(
          2300,
        );

        for (let i = 0; i < 2; i++) {
          await makeShopOrder(t.prisma, {
            buyerId: buyer.id,
            shopId: shop.id,
            productId: phone.product.id,
            variantId: phone.variants[0]!.id,
          });
        }
        const buyers = await send({ audience: 'BUYERS' }).expect(201);
        expect(buyers.body.recipientCount).toBe(1);
        const none = await send({ audience: 'AFFILIATES' }).expect(409);
        expect(none.body.code).toBe('NO_RECIPIENTS');
      });

      it('thu hồi: biến khỏi hộp thông báo, không thu hồi hai lần', async () => {
        const a = await send({}).expect(201);
        const recall = () =>
          t.http().post(`${API}/admin/announcements/${a.body.id}/recall`).set(auth(system));
        expect((await recall().expect(200)).body.recalledAt).not.toBeNull();
        expect(await inbox(seller)).toEqual([]);
        expect((await recall().expect(409)).body.code).toBe('ALREADY_RECALLED');
        await t
          .http()
          .post(`${API}/admin/announcements/${randomUUID()}/recall`)
          .set(auth(system))
          .expect(404);
      });

      it('chỉ SYSTEM; thiếu mã chống gửi lặp, link ra ngoài, nội dung ngắn thì báo lỗi', async () => {
        await send({}, randomUUID(), moderator).expect(403);
        expect((await send({}, null).expect(400)).body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
        await send({ link: 'https://ngoai.example' }).expect(400);
        await send({ link: '//ngoai.example' }).expect(400);
        await send({ content: 'ngắn' }).expect(400);
        await send({ audience: 'VIP' }).expect(400);
        expect(await t.prisma.notification.count()).toBe(0);
      });
    });

    // ===== Tổng quan =====

    describe('tổng quan (RPT-03)', () => {
      it('shop: việc đang chờ, đơn hôm nay, hàng hết; chưa có shop thì 409', async () => {
        await makeProduct(t.prisma, shop.id, { variants: [{ stock: 0 }] });
        for (const status of [
          'TO_CONFIRM',
          'TO_CONFIRM',
          'CONFIRMED',
          'CANCEL_REQUESTED',
        ] as const) {
          await makeShopOrder(t.prisma, {
            buyerId: buyer.id,
            shopId: shop.id,
            productId: phone.product.id,
            variantId: phone.variants[0]!.id,
            status,
          });
        }
        const res = await get('/shops/me/reports/overview', seller).expect(200);
        expect(res.body.todo).toMatchObject({
          toConfirm: 2,
          toShip: 1,
          cancelRequested: 1,
          outOfStock: 1,
          removedProducts: 0,
        });
        expect(res.body.shop).toMatchObject({ name: 'Táo Xanh Mobile', activeProducts: 2 });
        expect(res.body.sales.today).toEqual({ orderCount: 4, orderValue: 800_000 });
        expect(res.body.sales.week).toEqual({ orderCount: 4, orderValue: 800_000 });
        expect(res.body.sales.previousWeek).toEqual({ orderCount: 0, orderValue: 0 });
        expect(res.body.sales.daily).toHaveLength(7);
        expect(res.body.sales.topProducts[0]).toMatchObject({
          productId: phone.product.id,
          quantity: 8,
        });
        await get('/shops/me/reports/overview', buyer).expect(409);
      });

      it('đơn hôm qua, tuần trước tính đúng ngày giờ Việt Nam', async () => {
        const place = async (ago: number) => {
          const so = await makeShopOrder(t.prisma, {
            buyerId: buyer.id,
            shopId: shop.id,
            productId: phone.product.id,
            variantId: phone.variants[0]!.id,
          });
          await t.prisma.shopOrder.update({
            where: { id: so.id },
            data: { createdAt: new Date(Date.now() - ago) },
          });
        };
        await place(0);
        await place(DAY);
        await place(8 * DAY);
        await place(20 * DAY + HOUR);
        const { sales } = (await get('/shops/me/reports/overview', seller).expect(200)).body;
        expect(
          [sales.today, sales.yesterday, sales.week, sales.previousWeek].map((f) => f.orderCount),
        ).toEqual([1, 1, 2, 1]);
      });

      it('admin: chỉ thấy phần của bộ quyền mình', async () => {
        const keys = async (u: User) =>
          Object.keys((await get('/admin/reports/overview', u).expect(200)).body).sort();
        expect(await keys(moderator)).toEqual(['moderation']);
        expect(await keys(makeUser('Hỗ Trợ', ['SUPPORT']))).toEqual(['support']);
        expect(await keys(makeUser('Tài Chính', ['FINANCE']))).toEqual(['sales']);
        expect(await keys(system)).toEqual(['platform', 'sales']);
        await get('/admin/reports/overview', buyer).expect(403);
        // Báo cáo vận hành vẫn chỉ SYSTEM, FINANCE
        await get('/admin/reports/operations', moderator).expect(403);
        const body = (await get('/admin/reports/overview', system)).body;
        expect(body.platform).toMatchObject({ activeShops: 1, activeProducts: 1 });
      });
    });
  },
);
