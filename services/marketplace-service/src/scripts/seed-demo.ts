/**
 * Nạp dữ liệu DEMO cho marketplace: bộ danh mục, 14 shop đã duyệt ở Hà Nội, TP.HCM, Đà Nẵng, gần 200 sản
 * phẩm điện tử có biến thể và ảnh (shop A, B có hàng gốc; 12 shop còn lại bán lại một phần với giá, tên, lượt bán
 * riêng, xem demo-listings.ts), ảnh bìa gian hàng (scripts/render-shop-covers.mjs), voucher shop, voucher sàn, và
 * đơn cũ đã hoàn tất kèm đánh giá, một phần đánh giá có ảnh (demo-history.ts), Flash Sale các khung tới hết
 * ngày mai (demo-flash-sales.ts).
 * Tên, giá, màu, dung lượng, thông số thu thập từ thegioididong.com (scripts/crawl-demo-products.mjs) và
 * fptshop.com.vn; ảnh là ảnh chính hãng (Apple, Samsung, Logitech...) hoặc ảnh của FPT Shop, chỉ dùng cho đồ án và
 * buổi demo. Ảnh nằm ở services/marketplace-service/seed/images.
 * Chạy cùng các phần khác bằng `pnpm seed:demo` ở thư mục gốc (cần infra đang chạy và database đã migrate).
 * Chạy lại không tạo trùng: shop đã có thì chỉ thêm sản phẩm demo còn thiếu (so theo tên).
 */
import '../env';
import { DEMO_SHOPS, type ShopApplicationData } from '@san/shared';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma } from '../../generated/prisma';
import { ensureDefaultBrands } from '../brands/default-brands';
import { brandOf, foldText, words } from '../catalog/search/parse-query';
import { specsFromDescription, templateOf } from '../catalog/specs';
import { seedCategories } from '../categories/seed-categories';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import { productImagePrefix, shopCoverPrefix, shopLogoPrefix } from '../uploads/uploads.controller';
import { seedDemoFlashSales } from './demo-flash-sales';
import { seedDemoFollows, seedDemoHistory, seedDemoReviewImages } from './demo-history';
import { deriveListings, type DemoProduct } from './demo-listings';

const SEED_DIR = join(__dirname, '..', '..', 'seed');
const DAY = 24 * 60 * 60 * 1000;
/** Người tạo voucher sàn demo: lệnh trên máy chủ, không phải một admin cụ thể */
const SYSTEM_ID = '00000000-0000-0000-0000-000000000000';
/** Voucher demo chạy 90 ngày; chạy lại seed mà còn dưới 30 ngày thì gia hạn */
const VOUCHER_DAYS = 90;
const VOUCHER_MIN_LEFT_DAYS = 30;
/** Shop demo có nhãn "Chính hãng": đại lý lớn bán hàng chính hãng (Táo Xanh, Galaxy Hub, Sao Việt, Laptop Bách Khoa, Phương Nam) */
const DEMO_OFFICIAL_SHOPS = ['A', 'B', 'C', 'E', 'L'] as const;

async function main() {
  const prisma = new PrismaService();
  const config = new AppConfig();
  const storage = new StorageService(config);
  const upload = (key: string, file: string) =>
    storage.putPublic(key, readFileSync(join(SEED_DIR, 'images', file)), 'image/webp');

  try {
    const created = await seedCategories(prisma);
    console.log(`Danh mục: thêm ${created} mục mới.`);

    const leaves = await prisma.category.findMany({
      where: { parentId: { not: null } },
      include: { parent: true },
    });
    const categories = new Map(leaves.map((c) => [c.name, c.id]));
    const templates = new Map(leaves.map((c) => [c.name, templateOf(c)]));
    // Thương hiệu (CAT-05): tạo hãng mặc định còn thiếu, gắn cho sản phẩm demo theo tên
    await ensureDefaultBrands(prisma);
    const brands = await prisma.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    });
    const brandEntries = brands.map((b) => ({ key: b.slug, label: b.name, words: b.keywords }));
    const brandIds = new Map(brands.map((b) => [b.slug, b.id]));
    const base = (
      JSON.parse(readFileSync(join(SEED_DIR, 'demo-products.json'), 'utf8')) as {
        products: DemoProduct[];
      }
    ).products;
    const products = [...base, ...deriveListings(base)];

    type DemoShop = (typeof DEMO_SHOPS)[keyof typeof DEMO_SHOPS];

    /** Tạo một sản phẩm demo của shop: ảnh lên MinIO, biến thể và lịch sử nhập tồn ban đầu */
    const createDemoProduct = async (shop: DemoShop, p: DemoProduct, createdAt: Date) => {
      const categoryId = categories.get(p.category);
      if (!categoryId) throw new Error(`Không thấy danh mục "${p.category}"`);
      const images: Array<{ url: string; sort: number; option1Value: string | null }> = [];
      for (const [sort, img] of p.images.entries()) {
        const url = await upload(`${productImagePrefix(shop.owner.id)}demo-${img.file}`, img.file);
        images.push({ url, sort, option1Value: img.option1Value });
      }
      const prices = p.variants.map((v) => v.price);
      const brand = brandOf(words(foldText(p.name)), brandEntries);
      const specs = specsFromDescription(p.description, templates.get(p.category) ?? []);
      await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            shopId: shop.id,
            categoryId,
            brandId: brand && brandIds.get(brand.key),
            name: p.name,
            description: p.description,
            specs: specs as unknown as Prisma.InputJsonArray,
            weight: p.weight,
            option1Name: p.option1Name,
            option2Name: p.option2Name,
            minPrice: Math.min(...prices),
            maxPrice: Math.max(...prices),
            soldCount: p.soldCount,
            createdAt,
            images: { create: images },
          },
        });
        for (const [sort, v] of p.variants.entries()) {
          const variant = await tx.productVariant.create({
            data: { productId: product.id, sort, ...v },
          });
          if (v.stock > 0) {
            await tx.stockHistory.create({
              data: {
                variantId: variant.id,
                change: v.stock,
                stockAfter: v.stock,
                reason: 'Nhập ban đầu (dữ liệu demo)',
                createdBy: shop.owner.id,
                createdAt,
              },
            });
          }
        }
      });
    };

    for (const [code, shop] of Object.entries(DEMO_SHOPS) as Array<
      [keyof typeof DEMO_SHOPS, DemoShop]
    >) {
      const mine = products.filter((p) => p.shop === code);
      if (await prisma.shop.findUnique({ where: { id: shop.id } })) {
        // Shop đã có: chỉ thêm sản phẩm demo còn thiếu (so theo tên), khi dữ liệu demo có thêm hàng mới
        const have = new Set(
          (
            await prisma.product.findMany({ where: { shopId: shop.id }, select: { name: true } })
          ).map((p) => p.name),
        );
        const missing = mine.filter((p) => !have.has(p.name));
        // Đăng rải rác trong quá khứ để hàng thêm sau không chiếm hết mục "Hàng mới về"
        for (const [i, p] of missing.entries()) {
          await createDemoProduct(shop, p, new Date(Date.now() - (i * 3 + 2) * DAY));
        }
        console.log(
          missing.length
            ? `Shop ${shop.name}: thêm ${missing.length} sản phẩm demo mới.`
            : `Đã có shop ${shop.name} và đủ sản phẩm, bỏ qua.`,
        );
        continue;
      }
      // Địa chỉ lấy hàng: tỉnh theo tên (dữ liệu mẫu hoặc GHN thật), huyện/xã đầu tiên
      const province = await prisma.province.findFirst({
        // Chỉ lấy tỉnh có huyện và xã (GHN dev có dòng rỗng như "Hà Nội 02")
        where: { name: { contains: shop.city }, districts: { some: { wards: { some: {} } } } },
        orderBy: { id: 'asc' },
        include: {
          districts: {
            where: { wards: { some: {} } },
            take: 1,
            orderBy: { id: 'asc' },
            include: { wards: { take: 1 } },
          },
        },
      });
      const district = province?.districts[0];
      const ward = district?.wards[0];
      if (!province || !district || !ward) {
        throw new Error(
          'Chưa có danh sách tỉnh/huyện/xã. Chạy marketplace-service một lần (pnpm dev) để nạp, rồi chạy lại.',
        );
      }
      const logoUrl = await upload(
        `${shopLogoPrefix(shop.owner.id)}demo-logo.webp`,
        `shop-${code.toLowerCase()}-logo.webp`,
      );
      const pickupAddress = `${shop.street}, ${ward.name}, ${district.name}, ${province.name}`;
      const data: ShopApplicationData = {
        name: shop.name,
        description: shop.description,
        logoUrl,
        phone: shop.owner.phone,
        pickupAddress: {
          provinceId: province.id,
          districtId: district.id,
          wardCode: ward.code,
          provinceName: province.name,
          districtName: district.name,
          wardName: ward.name,
          street: shop.street,
        },
        bankAccount: { ...shop.bankAccount },
      };
      const joined = new Date(Date.now() - 120 * DAY);
      await prisma.shop.create({
        data: {
          id: shop.id,
          ownerId: shop.owner.id,
          status: 'ACTIVE',
          name: shop.name,
          description: shop.description,
          logoUrl,
          phone: shop.owner.phone,
          pickupProvinceId: province.id,
          pickupDistrictId: district.id,
          pickupWardCode: ward.code,
          pickupStreet: shop.street,
          pickupAddress,
          bankName: shop.bankAccount.bankName,
          bankAccountNumber: shop.bankAccount.accountNumber,
          bankAccountName: shop.bankAccount.accountName,
          createdAt: joined,
          applications: {
            create: {
              version: 1,
              type: 'REGISTER',
              status: 'APPROVED',
              data: data as object,
              requestKey: `demo-${shop.id}`,
              createdAt: joined,
              decidedAt: joined,
            },
          },
        },
      });

      for (const [index, p] of mine.entries()) {
        // Sản phẩm đăng rải rác trong 60 ngày qua để "Mới nhất" có thứ tự rõ
        await createDemoProduct(
          shop,
          p,
          new Date(Date.now() - (index * 3 + ((code.charCodeAt(0) - 65) % 3)) * DAY),
        );
      }
      console.log(`Đã tạo shop ${shop.name} với ${mine.length} sản phẩm.`);
    }

    // Nhãn "Chính hãng" (SHP-05) cho các đại lý lớn; admin đã gắn/gỡ lần nào (officialAt có giá trị) thì giữ nguyên

    const officialShops = DEMO_OFFICIAL_SHOPS.map((code) => DEMO_SHOPS[code].id);

    const marked = await prisma.shop.updateMany({
      where: { id: { in: officialShops }, officialAt: null },

      data: { official: true, officialAt: new Date() },
    });

    if (marked.count) console.log(`Gắn nhãn Chính hãng cho ${marked.count} shop.`);

    // Ảnh bìa gian hàng (SHP-07) cho shop demo chưa có ảnh bìa; seller đã tự đặt ảnh khác thì giữ nguyên
    let covers = 0;
    for (const [code, shop] of Object.entries(DEMO_SHOPS)) {
      const file = `shop-${code.toLowerCase()}-cover.webp`;
      if (!existsSync(join(SEED_DIR, 'images', file))) continue;
      const row = await prisma.shop.findUnique({
        where: { id: shop.id },
        select: { coverUrl: true },
      });
      if (!row || row.coverUrl) continue;
      const coverUrl = await upload(`${shopCoverPrefix(shop.owner.id)}demo-cover.webp`, file);
      await prisma.shop.update({ where: { id: shop.id }, data: { coverUrl } });
      covers++;
    }
    if (covers) console.log(`Đặt ảnh bìa cho ${covers} shop demo.`);

    // Voucher: 2 voucher shop + 1 voucher sàn, chạy 30 ngày (P2 chỉ hiện, áp vào đơn ở P3)
    const start = new Date();
    const end = new Date(start.getTime() + VOUCHER_DAYS * DAY);
    const vouchers = [
      {
        shopId: DEMO_SHOPS.A.id,
        code: 'TAOXANH500',
        name: 'Giảm 500.000đ đơn từ 15 triệu',
        discountType: 'AMOUNT' as const,
        value: 500_000,
        maxDiscount: null,
        minOrder: 15_000_000,
        createdBy: DEMO_SHOPS.A.owner.id,
      },
      {
        shopId: DEMO_SHOPS.B.id,
        code: 'GALAXY10',
        name: 'Giảm 10% tối đa 300.000đ',
        discountType: 'PERCENT' as const,
        value: 10,
        maxDiscount: 300_000,
        minOrder: 1_000_000,
        createdBy: DEMO_SHOPS.B.owner.id,
      },
      {
        shopId: DEMO_SHOPS.C.id,
        code: 'SAOVIET200',
        name: 'Giảm 200.000đ đơn từ 5 triệu',
        discountType: 'AMOUNT' as const,
        value: 200_000,
        maxDiscount: null,
        minOrder: 5_000_000,
        createdBy: DEMO_SHOPS.C.owner.id,
      },
      {
        shopId: DEMO_SHOPS.D.id,
        code: 'PHUKIEN15',
        name: 'Giảm 15% tối đa 50.000đ',
        discountType: 'PERCENT' as const,
        value: 15,
        maxDiscount: 50_000,
        minOrder: 200_000,
        createdBy: DEMO_SHOPS.D.owner.id,
      },
      {
        shopId: DEMO_SHOPS.H.id,
        code: 'MAYCU300',
        name: 'Giảm 300.000đ đơn từ 8 triệu',
        discountType: 'AMOUNT' as const,
        value: 300_000,
        maxDiscount: null,
        minOrder: 8_000_000,
        createdBy: DEMO_SHOPS.H.owner.id,
      },
      {
        shopId: null,
        code: 'SAN100K',
        name: 'Voucher sàn giảm 100.000đ đơn từ 2 triệu',
        discountType: 'AMOUNT' as const,
        value: 100_000,
        maxDiscount: null,
        minOrder: 2_000_000,
        createdBy: SYSTEM_ID,
      },
      {
        shopId: null,
        code: 'SAN5',
        name: 'Voucher sàn giảm 5% tối đa 300.000đ',
        discountType: 'PERCENT' as const,
        value: 5,
        maxDiscount: 300_000,
        minOrder: 5_000_000,
        createdBy: SYSTEM_ID,
      },
      // Mã miễn phí vận chuyển (VCH-04): giảm phí ship tối đa value, sàn chịu
      {
        shopId: null,
        code: 'FREESHIP30K',
        name: 'Miễn phí vận chuyển tối đa 30.000đ',
        discountType: 'SHIPPING' as const,
        value: 30_000,
        maxDiscount: null,
        minOrder: 300_000,
        createdBy: SYSTEM_ID,
      },
      {
        shopId: null,
        code: 'FREESHIP50K',
        name: 'Miễn phí vận chuyển tối đa 50.000đ cho đơn nhiều shop',
        discountType: 'SHIPPING' as const,
        value: 50_000,
        maxDiscount: null,
        minOrder: 2_000_000,
        createdBy: SYSTEM_ID,
      },
      {
        shopId: null,
        code: 'SAN50K',
        name: 'Voucher sàn giảm 50.000đ',
        discountType: 'AMOUNT' as const,
        value: 50_000,
        maxDiscount: null,
        minOrder: 300_000,
        createdBy: SYSTEM_ID,
      },
    ];
    for (const v of vouchers) {
      const existing = await prisma.voucher.findUnique({ where: { code: v.code } });
      if (existing) {
        // Chạy lại seed: voucher demo sắp hết hạn thì gia hạn để lúc trình diễn vẫn dùng được
        if (existing.endAt.getTime() < start.getTime() + VOUCHER_MIN_LEFT_DAYS * DAY) {
          await prisma.voucher.update({ where: { id: existing.id }, data: { endAt: end } });
          console.log(`Đã gia hạn voucher ${v.code}`);
        }
        continue;
      }
      await prisma.voucher.create({
        data: { ...v, startAt: start, endAt: end, quantity: 200, perUserLimit: 1 },
      });
      console.log(`Đã tạo voucher ${v.code}`);
    }

    await seedDemoHistory(prisma, new Set(products.map((p) => p.name)));
    await seedDemoReviewImages(prisma);
    await seedDemoFollows(prisma);
    await seedDemoFlashSales(prisma, config);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
