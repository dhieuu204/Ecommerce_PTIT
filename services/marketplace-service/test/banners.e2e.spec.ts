import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(100),
]);
const IMAGE = 'http://localhost:9000/san-public/banners/a.webp';

describeDb('Banner trang chủ (ADM-03)', () => {
  let t: TestApp;
  let admin: User;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    admin = makeUser('Quản Trị', ['SYSTEM']);
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const body = (extra: Record<string, unknown> = {}) => ({
    slot: 'HERO',
    imageUrl: IMAGE,
    alt: 'Điện thoại mới',
    link: '/danh-muc/dien-thoai',
    ...extra,
  });
  const create = (extra: Record<string, unknown> = {}, u: User = admin) =>
    t.http().post(`${API}/admin/banners`).set(auth(u)).send(body(extra));
  const shown = async () =>
    (await t.http().get(`${API}/banners`).expect(200)).body as Array<Record<string, unknown>>;

  it('chỉ admin SYSTEM quản lý và tải ảnh; ai cũng xem được banner đang hiện', async () => {
    await t.http().get(`${API}/admin/banners`).expect(401);
    await t.http().post(`${API}/uploads/banner-image`).attach('file', PNG, 'a.png').expect(401);
    for (const u of [makeUser('Kiểm Duyệt', ['MODERATION']), makeUser('Người Mua')]) {
      await t.http().get(`${API}/admin/banners`).set(auth(u)).expect(403);
      await create({}, u).expect(403);
      await t
        .http()
        .post(`${API}/uploads/banner-image`)
        .set(auth(u))
        .attach('file', PNG, 'a.png')
        .expect(403);
    }
    expect(await t.prisma.banner.count()).toBe(0);
    expect(await shown()).toEqual([]);
  });

  it('tải ảnh rồi thêm banner: hiện trên trang chủ, ghi nhật ký', async () => {
    const up = await t
      .http()
      .post(`${API}/uploads/banner-image`)
      .set(auth(admin))
      .attach('file', PNG, 'a.png')
      .expect(201);
    expect(up.body.url).toMatch(/\/san-public\/banners\/[0-9a-f-]{36}\.png$/);
    const res = await create({ imageUrl: up.body.url }).expect(201);
    expect(await shown()).toEqual([
      {
        id: res.body.id,
        slot: 'HERO',
        imageUrl: up.body.url,
        alt: 'Điện thoại mới',
        link: '/danh-muc/dien-thoai',
      },
    ]);
    const log = await t.prisma.auditLog.findFirstOrThrow({ where: { targetId: res.body.id } });
    expect(log).toMatchObject({ action: 'CREATE_BANNER', targetType: 'BANNER' });
  });

  it('theo thứ tự, bỏ banner ẩn, đúng số chỗ mỗi vị trí', async () => {
    await create({ alt: 'Sau', sort: 20 }).expect(201);
    await create({ alt: 'Trước', sort: 10 }).expect(201);
    await create({ alt: 'Ẩn', sort: 0, hidden: true }).expect(201);
    for (let i = 1; i <= 3; i++) {
      await create({ slot: 'SIDE', alt: `Nhỏ ${i}`, sort: i }).expect(201);
    }
    for (let i = 1; i <= 2; i++) {
      await create({ slot: 'LAPTOP', alt: `Máy ${i}`, sort: i }).expect(201);
    }
    const list = await shown();
    const of = (slot: string) => list.filter((b) => b.slot === slot).map((b) => b.alt);
    expect(of('HERO')).toEqual(['Trước', 'Sau']);
    expect(of('SIDE')).toEqual(['Nhỏ 1', 'Nhỏ 2']);
    expect(of('LAPTOP')).toEqual(['Máy 1']);
    const all = await t.http().get(`${API}/admin/banners`).set(auth(admin)).expect(200);
    expect(all.body).toHaveLength(8);
  });

  it('chỉ nhận ảnh tải từ sàn', async () => {
    for (const imageUrl of [
      'https://trang-khac.example/anh.webp',
      'http://localhost:9000/san-public/product-images/a.webp',
      'http://localhost:9000/san-public/banners/../product-images/a.webp',
      'http://localhost:9000/san-public/banners/',
    ]) {
      const res = await create({ imageUrl }).expect(400);
      expect(res.body.code).toBe('INVALID_BANNER_IMAGE');
    }
  });

  it('chỉ nhận đường dẫn trong sàn', async () => {
    for (const link of [
      'https://trang-khac.example',
      '//trang-khac.example',
      '/\\trang-khac.example',
      'javascript:alert(1)',
      'danh-muc/laptop',
      '',
    ]) {
      const res = await create({ link }).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
    await create({ link: '/tim-kiem?sort=newest' }).expect(201);
  });

  it('sửa, ẩn, xóa đều ghi nhật ký; không đổi gì thì không ghi', async () => {
    const { id } = (await create().expect(201)).body as { id: string };
    const patch = (data: object) =>
      t.http().patch(`${API}/admin/banners/${id}`).set(auth(admin)).send(data);
    await patch({ alt: 'Điện thoại mới' }).expect(200);
    await patch({ hidden: true, sort: 5 }).expect(200);
    expect(await shown()).toEqual([]);
    expect((await patch({ imageUrl: 'https://x.example/a.png' }).expect(400)).body.code).toBe(
      'INVALID_BANNER_IMAGE',
    );
    await t.http().delete(`${API}/admin/banners/${id}`).set(auth(admin)).expect(204);
    await t.http().delete(`${API}/admin/banners/${id}`).set(auth(admin)).expect(404);
    await patch({ sort: 1 }).expect(404);
    const logs = await t.prisma.auditLog.findMany({
      where: { targetId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual(['CREATE_BANNER', 'UPDATE_BANNER', 'DELETE_BANNER']);
    expect(logs[1]!.after).toEqual({ hidden: true, sort: 5 });
  });
});
