import type { Product, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(100),
]);

describeDb('Trang shop dạng khối, nhóm hàng, ghim (SHP-08)', () => {
  let t: TestApp;
  let seller: User;
  let other: User;
  let shop: Shop;
  let mine: Product[];
  let foreign: Product;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    seller = makeUser('Chủ Shop A');
    other = makeUser('Chủ Shop B');
    shop = await makeShop(t.prisma, seller.id, { name: 'Shop A' });
    const shopB = await makeShop(t.prisma, other.id, { name: 'Shop B' });
    mine = [];
    for (const name of ['Máy A', 'Máy B', 'Máy C']) {
      mine.push((await makeProduct(t.prisma, shop.id, { name })).product);
    }
    foreign = (await makeProduct(t.prisma, shopB.id, { name: 'Máy lạ' })).product;
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const req = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, u = seller) =>
    t.http()[method](`${API}${path}`).set(auth(u));
  const group = async (body: object, u = seller) =>
    (await req('post', '/shops/me/groups', u).send(body).expect(201)).body as { id: string };
  const products = async (query: object) =>
    (
      (
        await t
          .http()
          .get(`${API}/products`)
          .query({ shopId: shop.id, ...query })
          .expect(200)
      ).body.items as Array<{ name: string }>
    ).map((p) => p.name);
  const pub = async () =>
    (await t.http().get(`${API}/shops/${shop.id}/sections`).expect(200)).body as Array<{
      type: string;
      title: string | null;
      config: Record<string, unknown>;
      products?: Array<{ name: string }>;
    }>;

  describe('nhóm hàng', () => {
    it('thêm, sửa, xếp, xóa; người mua thấy nhóm đang hiện có hàng bán, đúng thứ tự shop xếp', async () => {
      const [a, b, c] = mine.map((p) => p.id);
      const g1 = await group({ name: ' Bán chạy tháng này ', productIds: [c, a] });
      const g2 = await group({ name: 'Trống' });
      const g3 = await group({ name: 'Ẩn', productIds: [b], hidden: true });
      const shopPage = async () =>
        (await t.http().get(`${API}/shops/${shop.id}`).expect(200)).body.groups;
      expect(await shopPage()).toEqual([
        { id: g1.id, name: 'Bán chạy tháng này', productCount: 2 },
      ]);
      expect(await products({ groupId: g1.id })).toEqual(['Máy C', 'Máy A']);
      expect(await products({ groupId: g3.id })).toEqual([]);

      // Hàng ẩn không tính; sắp xếp khác thì theo cách đó
      await t.prisma.product.update({ where: { id: c }, data: { status: 'HIDDEN' } });
      expect((await shopPage())[0].productCount).toBe(1);
      await req('patch', `/shops/me/groups/${g3.id}`)
        .send({ hidden: false, name: 'Hiện' })
        .expect(200);
      await req('put', '/shops/me/groups/order')
        .send({ ids: [g3.id, g1.id, g2.id] })
        .expect(204);
      expect((await shopPage()).map((g: { name: string }) => g.name)).toEqual([
        'Hiện',
        'Bán chạy tháng này',
      ]);
      const changed = await req('put', '/shops/me/groups/order').send({ ids: [g1.id] });
      expect([changed.status, changed.body.code]).toEqual([409, 'GROUPS_CHANGED']);
      await req('delete', `/shops/me/groups/${g2.id}`).expect(204);
      await req('delete', `/shops/me/groups/${g2.id}`).expect(404);
      expect((await req('get', '/shops/me/groups').expect(200)).body).toHaveLength(2);
    });

    it('không nhận hàng shop khác, tên trùng; không sửa được nhóm của shop khác', async () => {
      const bad = await req('post', '/shops/me/groups').send({
        name: 'X',
        productIds: [foreign.id],
      });
      expect(bad.status).toBe(400);
      expect(bad.body.details.fields).toHaveProperty('productIds');
      const g = await group({ name: 'Phụ kiện' });
      const dup = await req('post', '/shops/me/groups').send({ name: 'phụ kiện' });
      expect([dup.status, dup.body.code]).toEqual([409, 'GROUP_EXISTS']);
      await req('patch', `/shops/me/groups/${g.id}`, other).send({ name: 'Lấy' }).expect(404);
      await req('delete', `/shops/me/groups/${g.id}`, other).expect(404);
      await req('get', '/shops/me/groups', makeUser('Người Mua')).expect(409);
    });
  });

  describe('ghim', () => {
    const pin = (id: string, pinned: boolean, u = seller) =>
      req('patch', `/shops/me/products/${id}/pin`, u).send({ pinned });

    it('ghim sau đứng trước, bỏ ghim được; danh sách của seller báo đang ghim', async () => {
      await pin(mine[0]!.id, true).expect(200);
      await pin(mine[2]!.id, true).expect(200);
      expect(await products({ pinned: true })).toEqual(['Máy C', 'Máy A']);
      const list = await req('get', '/shops/me/products').expect(200);
      const pinned = list.body.items
        .filter((p: { pinned: boolean }) => p.pinned)
        .map((p: { name: string }) => p.name);
      expect(pinned.sort()).toEqual(['Máy A', 'Máy C']);
      await pin(mine[2]!.id, false).expect(200);
      expect(await products({ pinned: true })).toEqual(['Máy A']);
      await pin(foreign.id, true).expect(404);
    });

    it('tối đa 20 sản phẩm', async () => {
      for (let i = 0; i < 20; i++) {
        const { product } = await makeProduct(t.prisma, shop.id, { name: `Hàng ${i}` });
        await t.prisma.product.update({
          where: { id: product.id },
          data: { pinnedAt: new Date() },
        });
      }
      const res = await pin(mine[0]!.id, true);
      expect([res.status, res.body.code]).toEqual([409, 'TOO_MANY_PINNED']);
    });
  });

  describe('khối', () => {
    const customize = () => req('post', '/shops/me/sections/customize').expect(204);
    const list = async () =>
      (await req('get', '/shops/me/sections').expect(200)).body as {
        customized: boolean;
        sections: Array<{ id: string; type: string; title: string | null }>;
      };
    const add = (body: object, u = seller) => req('post', '/shops/me/sections', u).send(body);

    it('chưa tùy chỉnh: bố cục mặc định theo hàng ghim và nhóm của shop', async () => {
      expect((await pub()).map((s) => s.title ?? s.type)).toEqual([
        'VOUCHERS',
        'CATEGORIES',
        'Bán chạy nhất',
        'Hàng mới về',
      ]);
      await t.prisma.product.update({
        where: { id: mine[0]!.id },
        data: { pinnedAt: new Date() },
      });
      const g = await group({ name: 'Nhóm 1', productIds: [mine[1]!.id] });
      const sections = await pub();
      expect(sections.map((s) => s.title ?? s.type)).toEqual([
        'VOUCHERS',
        'CATEGORIES',
        'Sản phẩm nổi bật',
        'Nhóm 1',
        'Bán chạy nhất',
        'Hàng mới về',
      ]);
      expect(sections[2]!.config).toMatchObject({ pinned: true });
      expect(sections[3]!.config).toMatchObject({ groupId: g.id });
      const early = await add({ type: 'TEXT', config: { content: 'Xin chào' } });
      expect([early.status, early.body.code]).toEqual([409, 'NOT_CUSTOMIZED']);
    });

    it('tự dựng: thêm khối, xếp, ẩn, xóa, về mặc định; không ảnh hưởng trang chủ và shop khác', async () => {
      await customize();
      const up = await req('post', '/uploads/shop-page-image')
        .attach('file', PNG, 'a.png')
        .expect(201);
      const images = await add({
        type: 'IMAGES',
        title: 'Khuyến mãi',
        config: { images: [{ imageUrl: up.body.url, alt: 'Giảm giá', link: '/tim-kiem' }] },
      }).expect(201);
      await add({
        type: 'PRODUCTS',
        title: 'Chọn riêng',
        config: { productIds: [mine[2]!.id, mine[0]!.id] },
      }).expect(201);
      const ids = (await list()).sections.map((s) => s.id);
      await req('put', '/shops/me/sections/order')
        .send({ ids: [...ids].reverse() })
        .expect(204);
      const shown = await pub();
      expect(shown.map((s) => s.title ?? s.type).slice(0, 2)).toEqual(['Chọn riêng', 'Khuyến mãi']);
      expect(shown[0]!.products!.map((p) => p.name)).toEqual(['Máy C', 'Máy A']);

      await req('patch', `/shops/me/sections/${images.body.id}`).send({ hidden: true }).expect(200);
      expect((await pub()).some((s) => s.title === 'Khuyến mãi')).toBe(false);
      await req('delete', `/shops/me/sections/${images.body.id}`).expect(204);
      await req('patch', `/shops/me/sections/${ids[0]}`, other).send({ hidden: true }).expect(404);

      // Trang chủ và shop khác không đổi; sửa của seller không vào nhật ký admin
      expect(await t.prisma.pageSection.count({ where: { shopId: null } })).toBe(0);
      expect((await req('get', '/shops/me/sections', other).expect(200)).body.customized).toBe(
        false,
      );
      expect(await t.prisma.auditLog.count()).toBe(0);
      await req('post', '/shops/me/sections/reset').expect(204);
      expect((await list()).customized).toBe(false);
    });

    it('chỉ nhận khối, hàng, nhóm, ảnh của chính shop', async () => {
      await customize();
      const type = await add({ type: 'HERO' });
      expect([type.status, type.body.code]).toEqual([400, 'INVALID_SECTION_TYPE']);
      const dup = await add({ type: 'VOUCHERS' });
      expect([dup.status, dup.body.code]).toEqual([409, 'SECTION_EXISTS']);
      const p = await add({ type: 'PRODUCTS', config: { productIds: [foreign.id] } });
      expect(p.body.details.fields).toHaveProperty(['config.productIds']);
      const g = await group({ name: 'Của B' }, other);
      const bad = await add({ type: 'PRODUCTS', config: { groupId: g.id } });
      expect(bad.body.details.fields).toHaveProperty(['config.groupId']);
      const image = {
        imageUrl: `http://localhost:9000/san-public/shop-pages/${other.id}/a.png`,
        alt: 'x',
        link: '/',
      };
      const img = await add({ type: 'IMAGES', config: { images: [image] } });
      expect(img.status).toBe(400);
      const link = await add({
        type: 'IMAGES',
        config: {
          images: [
            {
              ...image,
              imageUrl: `http://localhost:9000/san-public/shop-pages/${seller.id}/a.png`,
              link: 'https://evil.example',
            },
          ],
        },
      });
      expect(link.body.details.fields).toHaveProperty(['config.images.0.link']);
    });

    it('shop bị đình chỉ: không hiện khối nào; shop chưa duyệt hoặc không có → 404', async () => {
      await t.prisma.shop.update({ where: { id: shop.id }, data: { status: 'SUSPENDED' } });
      expect(await pub()).toEqual([]);
      await t.prisma.shop.update({ where: { id: shop.id }, data: { status: 'PENDING' } });
      await t.http().get(`${API}/shops/${shop.id}/sections`).expect(404);
      await req('get', '/shops/me/sections').expect(409);
    });
  });
});
