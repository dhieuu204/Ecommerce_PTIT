import { randomUUID } from 'node:crypto';
import { AppError, type AuthUser } from '@san/nest-common';
import { PRODUCT_MODERATION_DECIDED, REVIEW_MODERATION_DECIDED } from '@san/shared';
import { MarketplaceClient } from '../src/clients/marketplace.client';
import { createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

const API = '/api/approval/v1';

describeDb('Gỡ sản phẩm và đánh giá không cần báo cáo (MOD-02, MOD-03), tổng quan (RPT-03)', () => {
  let t: TestApp;
  const admin = makeUser('Kiểm Duyệt', ['MODERATION']);
  const seller = makeUser('Chủ Shop');
  const buyer = makeUser('Người Viết');
  const productId = randomUUID();
  const reviewId = randomUUID();
  const shopId = randomUUID();
  /** Vé admin gửi kèm khi approval hỏi marketplace */
  let tokens: string[];

  beforeAll(async () => {
    t = await createTestApp();
    const client = t.app.get(MarketplaceClient);
    jest.spyOn(client, 'adminProduct').mockImplementation(async (authorization, id) => {
      tokens.push(authorization);
      if (id !== productId) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm.');
      return { id, name: 'Điện thoại X', image: 'http://img/x.png', shopId, ownerId: seller.id };
    });
    jest.spyOn(client, 'adminReview').mockImplementation(async (authorization, id) => {
      tokens.push(authorization);
      if (id !== reviewId) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đánh giá.');
      return {
        id,
        summary: '1 sao: lời lẽ thô tục',
        image: null,
        productId,
        shopId,
        ownerId: seller.id,
        buyerId: buyer.id,
      };
    });
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    tokens = [];
  });

  const auth = (u: AuthUser) => ({ Authorization: `Bearer ${t.token(u)}` });
  const post = (path: string, reason: string, u: AuthUser = admin) =>
    t.http().post(`${API}/admin/${path}`).set(auth(u)).send({ reason });
  const outbox = async (type: string) =>
    (await t.prisma.outboxEvent.findMany({ where: { type }, orderBy: { createdAt: 'asc' } })).map(
      (e) => (e.payload as { payload: Record<string, unknown> }).payload,
    );

  it('gỡ sản phẩm trực tiếp: lưu quyết định, phát sự kiện, ghi nhật ký; báo cáo đang chờ coi như đã xử lý', async () => {
    const pending = await t.prisma.violation.create({
      data: {
        targetType: 'PRODUCT',
        targetId: productId,
        targetName: 'Điện thoại X',
        shopId,
        ownerId: seller.id,
        status: 'PENDING',
        reporterId: buyer.id,
        reporterName: buyer.name,
        reportReason: 'SCAM',
        reportReasonLabel: 'Lừa đảo',
        reportNote: 'Mô tả vi phạm',
      },
    });
    const res = await post(`products/${productId}/remove`, 'Hàng giả, hàng nhái').expect(200);
    expect(res.body).toMatchObject({
      removed: true,
      items: [{ action: 'REMOVE', reason: 'Hàng giả, hàng nhái', decidedByName: admin.name }],
    });
    // Hỏi marketplace bằng chính vé của admin
    expect(tokens).toEqual([expect.stringMatching(/^Bearer /)]);
    const events = await outbox(PRODUCT_MODERATION_DECIDED);
    expect(events).toEqual([expect.objectContaining({ productId, shopId, action: 'REMOVE' })]);
    const handled = await t.prisma.violation.findUniqueOrThrow({ where: { id: pending.id } });
    expect(handled).toMatchObject({ status: 'RESOLVED', reason: 'Hàng giả, hàng nhái' });
    expect(
      await t.prisma.auditLog.count({ where: { action: 'REMOVE_PRODUCT', targetId: productId } }),
    ).toBe(1);

    const again = await post(`products/${productId}/remove`, 'Gỡ lần nữa').expect(409);
    expect(again.body.code).toBe('ALREADY_REMOVED');
    const restored = await post(`products/${productId}/restore`, 'Đã sửa thông tin').expect(200);
    expect(restored.body.removed).toBe(false);
    await post(`products/${productId}/remove`, 'Vi phạm lại').expect(200);
    // Thời điểm quyết định tăng dần để marketplace bỏ sự kiện cũ tới sau
    const at = (await outbox(PRODUCT_MODERATION_DECIDED)).map((e) => e.decidedAt as string);
    expect([...at].sort()).toEqual(at);
    expect(new Set(at).size).toBe(3);
  });

  it('chặn: không có quyền, không có sản phẩm, lý do ngắn, admin là chủ shop', async () => {
    await post(`products/${productId}/remove`, 'Lý do đủ dài', buyer).expect(403);
    await post(`products/${randomUUID()}/remove`, 'Lý do đủ dài').expect(404);
    await post(`products/${productId}/remove`, 'abc').expect(400);
    const owner = { ...seller, permissions: ['MODERATION' as const] };
    const res = await post(`products/${productId}/remove`, 'Tự gỡ hàng mình', owner).expect(403);
    expect(res.body.code).toBe('SELF_MODERATION_FORBIDDEN');
    expect(await outbox(PRODUCT_MODERATION_DECIDED)).toEqual([]);
  });

  it('gỡ và khôi phục đánh giá: lịch sử, sự kiện; chủ shop và người viết không tự xử lý được', async () => {
    for (const u of [seller, buyer]) {
      const res = await post(`reviews/${reviewId}/remove`, 'Muốn gỡ đánh giá này', {
        ...u,
        permissions: ['MODERATION'],
      }).expect(403);
      expect(res.body.code).toBe('SELF_MODERATION_FORBIDDEN');
    }
    expect((await post(`reviews/${reviewId}/restore`, 'Chưa gỡ mà').expect(409)).body.code).toBe(
      'NOT_REMOVED',
    );
    const res = await post(`reviews/${reviewId}/remove`, 'Lời lẽ xúc phạm, thô tục').expect(200);
    expect(res.body.removed).toBe(true);
    expect((await post(`reviews/${reviewId}/remove`, 'Gỡ lần nữa').expect(409)).body.code).toBe(
      'ALREADY_REMOVED',
    );
    await post(`reviews/${reviewId}/restore`, 'Xem lại thấy ổn').expect(200);
    const list = await t
      .http()
      .get(`${API}/admin/reviews/${reviewId}/decisions`)
      .set(auth(admin))
      .expect(200);
    expect(list.body.removed).toBe(false);
    expect(list.body.items.map((i: { action: string }) => i.action)).toEqual(['RESTORE', 'REMOVE']);
    const events = await outbox(REVIEW_MODERATION_DECIDED);
    expect(events.map((e) => e.action)).toEqual(['REMOVE', 'RESTORE']);
    expect(events[0]).toMatchObject({ reviewId, productId, shopId });
    expect((events[0]!.decidedAt as string) < (events[1]!.decidedAt as string)).toBe(true);
    await post(`reviews/${randomUUID()}/remove`, 'Không có đánh giá').expect(404);
  });

  it('tổng quan: chỉ trả số việc của bộ quyền mình', async () => {
    await t.prisma.violation.create({
      data: {
        targetType: 'SHOP',
        targetId: shopId,
        targetName: 'Shop',
        ownerId: seller.id,
        status: 'PENDING',
        reporterId: buyer.id,
      },
    });
    const get = (u: AuthUser) => t.http().get(`${API}/admin/overview`).set(auth(u));
    expect((await get(admin).expect(200)).body).toEqual({
      shopApplications: 0,
      affiliateApplications: 0,
      reports: 1,
    });
    expect((await get(makeUser('Hỗ Trợ', ['SUPPORT'])).expect(200)).body).toEqual({ disputes: 0 });
    expect((await get(makeUser('Tài Chính', ['FINANCE'])).expect(200)).body).toEqual({
      orderChecks: 0,
      withdrawals: 0,
      adjustments: 0,
    });
    expect((await get(makeUser('Hệ Thống', ['SYSTEM'])).expect(200)).body).toEqual({});
    await get(buyer).expect(403);
  });
});
