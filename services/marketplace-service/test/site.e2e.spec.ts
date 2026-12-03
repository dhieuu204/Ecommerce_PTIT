import { contrastWithWhite } from '../src/site/site-defaults';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;

describeDb('Thông tin sàn (ADM-06)', () => {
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
  const site = async () => (await t.http().get(`${API}/site`).expect(200)).body;
  const put = (key: string, body: object, u: User = admin) =>
    t.http().put(`${API}/admin/site/${key}`).set(auth(u)).send(body);

  it('chưa đặt thì dùng mặc định; chỉ SYSTEM sửa được', async () => {
    expect((await site()).brand).toEqual({ name: 'HK Shop', logoUrl: null });
    await t.http().put(`${API}/admin/site/brand`).send({ name: 'X' }).expect(401);
    await put('brand', { name: 'Sàn Khác' }, makeUser('Tài Chính', ['FINANCE'])).expect(403);
    expect((await site()).brand.name).toBe('HK Shop');
  });

  it('đổi tên sàn, ghi nhật ký, về mặc định được', async () => {
    const res = await put('brand', { name: '  Sàn Mới ' }).expect(200);
    expect(res.body.brand).toEqual({ name: 'Sàn Mới', logoUrl: null });
    expect((await site()).brand.name).toBe('Sàn Mới');
    const customized = await t
      .http()
      .get(`${API}/admin/site/customized`)
      .set(auth(admin))
      .expect(200);
    expect(customized.body).toEqual(['brand']);
    const log = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'UPDATE_SITE' } });
    expect(log).toMatchObject({ targetType: 'SITE', targetId: 'brand' });
    await t.http().delete(`${API}/admin/site/brand`).set(auth(admin)).expect(200);
    expect((await site()).brand.name).toBe('HK Shop');
    await t.http().delete(`${API}/admin/site/khong-co`).set(auth(admin)).expect(404);
  });

  it('không cho ký tự có thể chen vào địa chỉ email; logo phải tải từ sàn', async () => {
    for (const name of ['A', 'Sàn <x@y.vn>', 'Sàn "giả"', 'x'.repeat(31)]) {
      await put('brand', { name }).expect(400);
    }
    const res = await put('brand', { name: 'Sàn', logoUrl: 'https://ngoai.example/l.png' }).expect(
      400,
    );
    expect(res.body.code).toBe('INVALID_BANNER_IMAGE');
    await put('brand', {
      name: 'Sàn',
      logoUrl: 'http://localhost:9000/san-public/banners/a.webp',
    }).expect(200);
  });

  it('liên hệ: mục trống thành null, sai dạng thì báo đúng ô', async () => {
    const res = await put('contact', {
      hotline: '1900 1234',
      email: 'hotro@hktech.space',
      address: '',
      socials: [{ label: 'Facebook', url: 'https://facebook.com/hkshop' }],
    }).expect(200);
    expect(res.body.contact).toEqual({
      hotline: '1900 1234',
      email: 'hotro@hktech.space',
      address: null,
      hours: null,
      socials: [{ label: 'Facebook', url: 'https://facebook.com/hkshop' }],
    });
    const bad = await put('contact', {
      email: 'sai',
      socials: [{ label: 'X', url: 'javascript:alert(1)' }],
    }).expect(400);
    expect(Object.keys(bad.body.details.fields)).toEqual(
      expect.arrayContaining(['email', 'socials.0.url']),
    );
  });

  it('chân trang: nhận trang trong sàn và https, chặn link nguy hiểm', async () => {
    const col = (link: string) => ({ columns: [{ title: 'Cột', items: [{ label: 'A', link }] }] });
    for (const link of ['javascript:alert(1)', 'http://khong-an-toan.vn', '//ngoai.vn', 'x']) {
      await put('footer', col(link)).expect(400);
    }
    await put('footer', col('/trang/gioi-thieu')).expect(200);
    await put('footer', col('https://doi-tac.vn/a')).expect(200);
    await put('footer', { columns: [] }).expect(200);
    expect((await site()).footer.columns).toEqual([]);
  });

  it('màu chủ đạo: đúng dạng và đủ đậm để chữ trắng đọc được', async () => {
    expect(contrastWithWhite('#ee4d2d')).toBeGreaterThan(3);
    await put('theme', { primary: '#1D4ED8' }).expect(200);
    expect((await site()).theme).toEqual({ primary: '#1d4ed8' });
    await put('theme', { primary: 'red' }).expect(400);
    const res = await put('theme', { primary: '#ffe08a' }).expect(400);
    expect(res.body.details.fields.primary).toContain('quá nhạt');
    expect((await site()).theme.primary).toBe('#1d4ed8');
  });

  it('thông tin sàn công khai không lẫn dữ liệu nội bộ', async () => {
    await t.prisma.siteContent.create({ data: { key: 'default_pages', value: { done: true } } });
    expect(Object.keys(await site()).sort()).toEqual([
      'assistant',
      'brand',
      'contact',
      'footer',
      'theme',
    ]);
  });

  it('tên trợ lý và câu gợi ý (HC-01, HC-02): đặt, kiểm tra, về mặc định', async () => {
    expect((await site()).assistant.name).toBe('Trợ lý HK');
    const body = {
      name: ' Trợ lý Mua Sắm ',
      samples: [' Laptop đồ họa tầm 30 triệu '],
      productSamples: [],
    };
    await put('assistant', body, makeUser('Khách')).expect(403);
    await put('assistant', body).expect(200);
    expect((await site()).assistant).toEqual({
      name: 'Trợ lý Mua Sắm',
      samples: ['Laptop đồ họa tầm 30 triệu'],
      productSamples: [],
    });
    await put('assistant', { ...body, name: 'A' }).expect(400);
    await put('assistant', { ...body, samples: ['ngắn'] }).expect(400);
    await put('assistant', {
      ...body,
      samples: Array.from({ length: 7 }, (_, i) => `Câu hỏi số ${i}`),
    }).expect(400);
    await put('assistant', { ...body, samples: ['Câu trùng nhau', 'Câu trùng nhau'] }).expect(400);
    await t.http().delete(`${API}/admin/site/assistant`).set(auth(admin)).expect(200);
    expect((await site()).assistant.name).toBe('Trợ lý HK');
  });
});
