import type { Category, Product, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;
type Section = {
  id: string;
  type: string;
  title: string | null;
  config: Record<string, unknown>;
  hidden: boolean;
};

const IMAGE = 'http://localhost:9000/san-public/banners/a.webp';

describeDb('Trang chủ dạng khối (ADM-04)', () => {
  let t: TestApp;
  let admin: User;
  let shop: Shop;
  let products: Product[];
  let phones: Category;
  let laptops: Category;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    admin = makeUser('Quản Trị', ['SYSTEM']);
    laptops = await t.prisma.category.create({
      data: { name: 'Laptop', slug: 'laptop-x', sort: 2 },
    });
    phones = await t.prisma.category.create({
      data: { name: 'Điện thoại', slug: 'dien-thoai-x', sort: 1 },
    });
    shop = await makeShop(t.prisma, makeUser('Chủ Shop').id, { name: 'Galaxy Hub' });
    products = [];
    for (const name of ['Máy A', 'Máy B', 'Máy C']) {
      products.push((await makeProduct(t.prisma, shop.id, { name })).product);
    }
    // Danh mục của dữ liệu mẫu đứng sau hai danh mục của test
    await t.prisma.category.updateMany({
      where: { id: { notIn: [phones.id, laptops.id] } },
      data: { sort: 100 },
    });
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const PATH = `${API}/admin/home-sections`;
  const home = async () =>
    (await t.http().get(`${API}/home-sections`).expect(200)).body as Array<
      Section & { key: string; products?: Array<{ id: string }>; shops?: Array<{ id: string }> }
    >;
  const list = async () =>
    (await t.http().get(PATH).set(auth(admin)).expect(200)).body as {
      customized: boolean;
      sections: Section[];
    };
  const customize = () => t.http().post(`${PATH}/customize`).set(auth(admin)).expect(204);
  const create = (body: object) => t.http().post(PATH).set(auth(admin)).send(body);
  const patch = (id: string, body: object) =>
    t.http().patch(`${PATH}/${id}`).set(auth(admin)).send(body);

  it('chỉ admin SYSTEM được sửa; ai cũng xem được trang chủ', async () => {
    await t.http().get(PATH).expect(401);
    for (const u of [makeUser('Kiểm Duyệt', ['MODERATION']), makeUser('Khách')]) {
      await t.http().get(PATH).set(auth(u)).expect(403);
      await t.http().post(`${PATH}/customize`).set(auth(u)).expect(403);
      await t.http().post(PATH).set(auth(u)).send({ type: 'TEXT' }).expect(403);
      await t.http().post(`${PATH}/reset`).set(auth(u)).expect(403);
    }
    expect((await home()).length).toBeGreaterThan(0);
  });

  it('chưa tùy chỉnh: khu nổi bật theo thứ tự danh mục admin xếp, không theo tên cố định', async () => {
    let sections = await home();
    expect(sections.map((s) => s.type)).toEqual([
      'HERO',
      'VOUCHERS',
      'CATEGORIES',
      'SHOPS',
      'PRODUCTS',
      'FLASH_SALE',
      'SPOTLIGHT',
      'PROMO_PRODUCTS',
      'FEATURED_SHOPS',
      'PRODUCTS',
    ]);
    expect(sections[4]).toMatchObject({
      title: 'Điện thoại nổi bật',
      config: { categoryId: phones.id },
    });
    expect(sections[7]!.config.categoryId).toBe(laptops.id);

    // Đổi thứ tự danh mục là trang chủ đổi theo
    await t.prisma.category.update({ where: { id: laptops.id }, data: { sort: 0 } });
    sections = await home();
    expect(sections[4]!.title).toBe('Laptop nổi bật');
    expect((await list()).customized).toBe(false);
  });

  it('phải bấm bắt đầu tùy chỉnh mới sửa được; bấm hai lần → 409', async () => {
    const res = await create({ type: 'TEXT', config: { content: 'Chào' } }).expect(409);
    expect(res.body.code).toBe('NOT_CUSTOMIZED');
    await customize();
    const again = await t.http().post(`${PATH}/customize`).set(auth(admin)).expect(409);
    expect(again.body.code).toBe('ALREADY_CUSTOMIZED');
    const after = await list();
    expect(after.customized).toBe(true);
    expect(after.sections).toHaveLength(10);
    expect(after.sections.every((s) => !!s.id)).toBe(true);
  });

  it('thêm, sửa, ẩn, xóa khối; trang chủ đổi theo', async () => {
    await customize();
    const res = await create({
      type: 'TEXT',
      title: 'Tin',
      config: { content: 'Xin chào' },
    }).expect(201);
    expect((await home()).at(-1)).toMatchObject({ type: 'TEXT', title: 'Tin' });
    await patch(res.body.id, { title: 'Tin mới' }).expect(200);
    expect((await home()).at(-1)!.title).toBe('Tin mới');
    await patch(res.body.id, { hidden: true }).expect(200);
    expect((await home()).some((s) => s.type === 'TEXT')).toBe(false);
    expect((await list()).sections.some((s) => s.type === 'TEXT')).toBe(true);
    await t.http().delete(`${PATH}/${res.body.id}`).set(auth(admin)).expect(204);
    expect((await list()).sections.some((s) => s.type === 'TEXT')).toBe(false);
    const logs = await t.prisma.auditLog.findMany({ where: { targetId: res.body.id } });
    expect(logs.map((l) => l.action).sort()).toEqual([
      'CREATE_SECTION',
      'DELETE_SECTION',
      'UPDATE_SECTION',
      'UPDATE_SECTION',
    ]);
  });

  it('xếp lại thứ tự; gửi thiếu khối → 409', async () => {
    await customize();
    const ids = (await list()).sections.map((s) => s.id);
    const order = [...ids].reverse();
    await t.http().put(`${PATH}/order`).set(auth(admin)).send({ ids: order }).expect(204);
    expect((await list()).sections.map((s) => s.id)).toEqual(order);
    const res = await t
      .http()
      .put(`${PATH}/order`)
      .set(auth(admin))
      .send({ ids: ids.slice(1) })
      .expect(409);
    expect(res.body.code).toBe('SECTIONS_CHANGED');
  });

  it('khối tự chọn sản phẩm: giữ thứ tự, bỏ hàng ẩn và hàng của shop bị đình chỉ', async () => {
    await customize();
    const ids = [products[2]!.id, products[0]!.id, products[1]!.id];
    await create({ type: 'PRODUCTS', title: 'Chọn tay', config: { productIds: ids } }).expect(201);
    expect((await home()).at(-1)!.products!.map((p) => p.id)).toEqual(ids);
    await t.prisma.product.update({ where: { id: ids[1]! }, data: { status: 'HIDDEN' } });
    expect((await home()).at(-1)!.products!.map((p) => p.id)).toEqual([ids[0], ids[2]]);
    await t.prisma.shop.update({ where: { id: shop.id }, data: { status: 'SUSPENDED' } });
    expect((await home()).at(-1)!.products).toEqual([]);
  });

  it('khối tự chọn shop: giữ thứ tự, bỏ shop bị đình chỉ', async () => {
    await customize();
    const other = await makeShop(t.prisma, makeUser('Chủ Hai').id, { name: 'Sao Việt' });
    await makeProduct(t.prisma, other.id, { name: 'Máy D' });
    await create({
      type: 'SHOPS',
      title: 'Shop chọn tay',
      config: { shopIds: [other.id, shop.id] },
    }).expect(201);
    expect((await home()).at(-1)!.shops!.map((s) => s.id)).toEqual([other.id, shop.id]);
    await t.prisma.shop.update({ where: { id: other.id }, data: { status: 'SUSPENDED' } });
    expect((await home()).at(-1)!.shops!.map((s) => s.id)).toEqual([shop.id]);
  });

  it('kiểm cấu hình theo loại khối, báo đúng ô sai, bỏ trường thừa', async () => {
    await customize();
    const bad = async (body: object, field: string) => {
      const res = await create(body).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(Object.keys(res.body.details.fields)).toContain(field);
    };
    await bad({ type: 'TEXT', config: {} }, 'config.content');
    await bad({ type: 'PRODUCTS', config: { productIds: ['x'] } }, 'config.productIds');
    await bad({ type: 'PRODUCTS', config: { sort: 'lung-tung' } }, 'config.sort');
    await bad({ type: 'IMAGES', config: { images: [] } }, 'config.images');
    await bad(
      {
        type: 'IMAGES',
        config: { images: [{ imageUrl: IMAGE, alt: 'A', link: 'https://ngoai.example' }] },
      },
      'config.images.0.link',
    );
    const res = await create({
      type: 'TEXT',
      config: { content: 'Chào', la: 'thừa', productIds: ['x'] },
    }).expect(201);
    expect(res.body.config).toEqual({ content: 'Chào' });
  });

  it('ảnh trong khối phải tải từ sàn', async () => {
    await customize();
    const images = (imageUrl: string) => ({
      type: 'IMAGES',
      config: { images: [{ imageUrl, alt: 'Quảng cáo', link: '/gian-hang' }] },
    });
    const res = await create(images('https://ngoai.example/a.webp')).expect(400);
    expect(res.body.code).toBe('INVALID_BANNER_IMAGE');
    await create(images(IMAGE)).expect(201);
    const promo = await create({
      type: 'PROMO_PRODUCTS',
      config: { imageUrl: 'https://ngoai.example/a.webp' },
    }).expect(400);
    expect(promo.body.code).toBe('INVALID_BANNER_IMAGE');
  });

  it('khối chỉ có một (banner, Flash Sale…) không thêm được lần hai; khối thường thêm nhiều lần', async () => {
    await customize();
    expect((await create({ type: 'HERO' }).expect(409)).body.code).toBe('SECTION_EXISTS');
    const hero = (await list()).sections.find((s) => s.type === 'HERO')!;
    const res = await patch(hero.id, { config: { la: 'thừa' } }).expect(200);
    expect(res.body.config).toEqual({});
    await create({ type: 'PRODUCTS', title: 'Một', config: {} }).expect(201);
    await create({ type: 'PRODUCTS', title: 'Hai', config: {} }).expect(201);
  });

  it('không xóa được khối cuối cùng; về mặc định thì bỏ hết tùy chỉnh và ghi nhật ký', async () => {
    await customize();
    const ids = (await list()).sections.map((s) => s.id);
    for (const id of ids.slice(1)) {
      await t.http().delete(`${PATH}/${id}`).set(auth(admin)).expect(204);
    }
    const res = await t.http().delete(`${PATH}/${ids[0]}`).set(auth(admin)).expect(409);
    expect(res.body.code).toBe('LAST_SECTION');
    await t.http().post(`${PATH}/reset`).set(auth(admin)).expect(204);
    expect((await list()).customized).toBe(false);
    expect(await home()).toHaveLength(10);
    expect(await t.prisma.auditLog.count({ where: { action: 'RESET_HOME' } })).toBe(1);
  });

  it('khối của trang shop (có shop_id) không lẫn vào trang chủ và không sửa được từ đây', async () => {
    const row = await t.prisma.pageSection.create({
      data: { shopId: shop.id, type: 'TEXT', config: { content: 'Của shop' } },
    });
    expect((await list()).customized).toBe(false);
    expect((await home()).some((s) => s.type === 'TEXT')).toBe(false);
    await patch(row.id, { title: 'x' }).expect(404);
  });
});
