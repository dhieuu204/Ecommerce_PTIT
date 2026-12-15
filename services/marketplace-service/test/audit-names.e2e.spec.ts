import { randomUUID } from 'node:crypto';
import { AUDIT_TARGET_NAMER, auditKey, type AuditTargetNamer } from '@san/nest-common';
import { createProduct, createShop, loadCategories, simpleBody } from './catalog-fixtures';
import { createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

describeDb('Nhật ký thao tác: tên đối tượng (QT-25)', () => {
  let t: TestApp;
  const seller = makeUser('Nguyễn Văn An');

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  it('tra tên shop, sản phẩm, voucher, mục nội dung sàn; mã lạ hoặc không còn thì bỏ qua', async () => {
    const shop = await createShop(t, seller, 'ACTIVE', 'Táo Xanh');
    const cat = await loadCategories(t);
    const product = await createProduct(
      t,
      seller,
      simpleBody(seller.id, cat('op-lung'), { name: 'Ốp lưng iPhone 16' }),
    );
    const voucher = await t.prisma.voucher.create({
      data: {
        code: 'HK50K',
        name: 'Giảm 50 nghìn',
        discountType: 'AMOUNT',
        value: 50_000,
        quantity: 10,
        createdBy: seller.id,
        startAt: new Date(),
        endAt: new Date(Date.now() + 86_400_000),
      },
    });
    const gone = randomUUID();

    const names = await t.app.get<AuditTargetNamer>(AUDIT_TARGET_NAMER).names([
      { targetType: 'SHOP', targetId: shop.id },
      { targetType: 'PRODUCT', targetId: product.id },
      { targetType: 'VOUCHER', targetId: voucher.id },
      { targetType: 'PRODUCT', targetId: gone },
      { targetType: 'PAGE_SECTION', targetId: 'home' },
      { targetType: 'FLASH_SALE', targetId: 'hours' },
      { targetType: 'REASONS', targetId: 'BUYER_CANCEL' },
      { targetType: 'REASONS', targetId: 'toString' },
      { targetType: 'SITE', targetId: 'contact' },
    ]);

    expect(Object.fromEntries(names)).toEqual({
      [auditKey('SHOP', shop.id)]: 'Táo Xanh',
      [auditKey('PRODUCT', product.id)]: 'Ốp lưng iPhone 16',
      [auditKey('VOUCHER', voucher.id)]: 'HK50K',
      // Không có bảng riêng: đặt tên theo mã
      [auditKey('PAGE_SECTION', 'home')]: '(cả trang)',
      [auditKey('FLASH_SALE', 'hours')]: 'Khung giờ',
      [auditKey('REASONS', 'BUYER_CANCEL')]: 'Người mua hủy đơn',
      [auditKey('SITE', 'contact')]: 'Liên hệ',
    });
  });
});
