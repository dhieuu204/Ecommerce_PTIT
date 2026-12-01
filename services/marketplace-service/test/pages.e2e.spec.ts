import { DEFAULT_PAGES, REQUIRED_SLUGS } from '../src/pages/default-pages';
import { PagesService } from '../src/pages/pages.service';
import { SITE_DEFAULTS } from '../src/site/site-defaults';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;

describeDb('Trang nội dung (ADM-05)', () => {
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
  const PATH = `${API}/admin/pages`;
  const body = (extra: object = {}) => ({
    title: 'Tuyển dụng',
    slug: 'tuyen-dung',
    content: '# Vị trí',
    ...extra,
  });
  const create = (extra: object = {}, u: User = admin) =>
    t.http().post(PATH).set(auth(u)).send(body(extra));
  const seed = () => t.app.get(PagesService).seedDefaults();
  const bySlug = async (slug: string) =>
    (await t.http().get(PATH).set(auth(admin)).expect(200)).body.find(
      (p: { slug: string }) => p.slug === slug,
    ) as { id: string; required: boolean };

  it('tạo trang mặc định đúng một lần, hai bản service chạy cùng lúc cũng không trùng', async () => {
    const results = await Promise.all([seed(), seed()]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await t.prisma.page.count()).toBe(DEFAULT_PAGES.length);
    const { id } = await bySlug('gioi-thieu');
    await t.http().delete(`${PATH}/${id}`).set(auth(admin)).expect(204);
    expect(await seed()).toBe(false);
    expect(await t.prisma.page.count({ where: { slug: 'gioi-thieu' } })).toBe(0);
  });

  it('mọi trang mà form bắt đồng ý và chân trang mặc định dẫn tới đều có sẵn', async () => {
    const slugs = DEFAULT_PAGES.map((p) => p.slug);
    expect(slugs).toEqual(expect.arrayContaining(REQUIRED_SLUGS));
    const footerPages = SITE_DEFAULTS.footer.columns
      .flatMap((c) => c.items)
      .filter((i) => i.link.startsWith('/trang/'))
      .map((i) => i.link.slice('/trang/'.length));
    expect(slugs).toEqual(expect.arrayContaining(footerPages));
  });

  it('chỉ SYSTEM soạn được; khách xem trang đang hiện, không xem được trang ẩn', async () => {
    await create({}, makeUser('Hỗ Trợ', ['SUPPORT'])).expect(403);
    await t.http().post(PATH).send(body()).expect(401);
    const { id } = (await create().expect(201)).body;
    const res = await t.http().get(`${API}/pages/tuyen-dung`).expect(200);
    expect(res.body).toMatchObject({ title: 'Tuyển dụng', content: '# Vị trí' });
    expect(res.body.id).toBeUndefined();
    await t.http().patch(`${PATH}/${id}`).set(auth(admin)).send({ hidden: true }).expect(200);
    await t.http().get(`${API}/pages/tuyen-dung`).expect(404);
    expect((await t.http().get(`${API}/pages`).expect(200)).body).toEqual([]);
  });

  it('đường dẫn không trùng, đúng dạng', async () => {
    const { id } = (await create().expect(201)).body;
    expect((await create().expect(409)).body.code).toBe('SLUG_TAKEN');
    await create({ slug: 'Có Dấu' }).expect(400);
    await create({ slug: 'trang-khac' }).expect(201);
    const res = await t
      .http()
      .patch(`${PATH}/${id}`)
      .set(auth(admin))
      .send({ slug: 'trang-khac' })
      .expect(409);
    expect(res.body.code).toBe('SLUG_TAKEN');
  });

  it('trang bắt buộc: sửa nội dung được, không xóa, ẩn, đổi đường dẫn', async () => {
    await seed();
    for (const slug of REQUIRED_SLUGS) {
      const page = await bySlug(slug);
      expect(page.required).toBe(true);
      const patch = (data: object) =>
        t.http().patch(`${PATH}/${page.id}`).set(auth(admin)).send(data);
      expect((await patch({ hidden: true }).expect(409)).body.code).toBe('PAGE_REQUIRED');
      expect((await patch({ slug: 'ten-khac' }).expect(409)).body.code).toBe('PAGE_REQUIRED');
      await t.http().delete(`${PATH}/${page.id}`).set(auth(admin)).expect(409);
      await patch({ content: 'Nội dung mới' }).expect(200);
      const res = await t.http().get(`${API}/pages/${slug}`).expect(200);
      expect(res.body.content).toBe('Nội dung mới');
    }
  });

  it('sửa ghi nhật ký đúng phần đổi; không đổi thì không ghi', async () => {
    const { id } = (await create().expect(201)).body;
    const patch = (data: object) =>
      t.http().patch(`${PATH}/${id}`).set(auth(admin)).send(data).expect(200);
    await patch({ title: 'Tuyển dụng' });
    await patch({ content: 'Mới' });
    const logs = await t.prisma.auditLog.findMany({ where: { action: 'UPDATE_PAGE' } });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.after).toEqual({ title: 'Tuyển dụng', content: 'Mới' });
  });
});
